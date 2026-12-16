/**
 * V5-6.65 — Lecture et écriture des rôles, côté serveur.
 *
 * Trois principes, hérités des lots précédents :
 *
 *  1. **La table peut manquer.** Une base qui n'a pas encore appliqué la
 *     migration 0023 doit continuer à fonctionner : on lit `to_regclass`, et à
 *     défaut on répond les **défauts** de `permissions.ts` — jamais « tout
 *     permis », jamais une erreur qui bloquerait la navigation.
 *  2. **On n'invente pas de droit.** Une clé inconnue est retirée (le catalogue
 *     est la seule vérité) ; un rôle inconnu de l'école est refusé.
 *  3. **Chaque changement est journalisé** avec le diff exact (ajouté / retiré),
 *     dans `school_audit_log`, comme les autres écritures sensibles.
 *
 * SQL brut plutôt que Drizzle : ces deux tables peuvent ne pas exister, et une
 * requête qui échoue doit se traduire par « défauts », pas par un 500.
 */

import { pool } from "@/db";
import { writeAudit, type School } from "@/lib/school-access";
import { diffPermissions, parsePermissions, permissionsFor, rolesForSchool } from "@/lib/permissions";

export type RoleRecord = {
  roleKey: string;
  configured: boolean;
  /** Droits effectivement appliqués (configurés ou défauts). */
  permissions: string[];
  /** Vrai quand la ligne suit encore les défauts de la plateforme. */
  isDefault: boolean;
  updatedAt: string | null;
  /** Nom libre saisi par l'école (`null` = nom du dictionnaire). */
  displayName?: string | null;
  /** `archived` : lisible pour l'historique, plus attribuable. */
  status?: "active" | "archived";
  /** Modèle proposé par la plateforme : se clone, ne s'attribue pas. */
  isTemplate?: boolean;
  position?: number;
};

/** Qui écrit. `role: null` = personne : la garde le traite comme sans droit. */
type Actor = { userId: number | null; role: string | null };

/** La migration 0023 est-elle appliquée ? Mise en cache par processus. */
let availability: boolean | null = null;

export async function rolesAvailable(force = false): Promise<boolean> {
  if (availability !== null && !force) return availability;
  try {
    const result = await pool.query<{ present: boolean }>(
      "select (to_regclass('public.roles') is not null and to_regclass('public.role_permissions') is not null) as present",
    );
    availability = Boolean(result.rows[0]?.present);
  } catch {
    availability = false;
  }
  return availability;
}

/** Pour les tests : oublie le cache d'une exécution à l'autre. */
export function resetRolesCache(): void {
  availability = null;
}

const fixedRoles = (school: School) => new Set(rolesForSchool(school));

/**
 * V5-7.01 (P1b) — Le rôle existe-t-il pour cette école ?
 *
 * Les quatre d'origine, ou un rôle créé depuis 0031. La requête porte sur
 * `status = 'active'` : un rôle archivé existe pour l'historique mais ne
 * s'attribue plus, donc il « n'existe pas » du point de vue des droits.
 *
 * Sur une base antérieure à 0031, la colonne `status` manque : la requête
 * échoue et la réponse est « non » — exactement le comportement d'avant, où
 * seuls les quatre rôles existaient.
 */
export async function roleKnown(school: School, roleKey: string): Promise<boolean> {
  if (fixedRoles(school).has(roleKey)) return true;
  if (!(await rolesAvailable())) return false;
  try {
    const result = await pool.query(
      // V5-7.04 — un MODELE n'est pas un role : il se clone, il ne s'attribue
      // pas. Sans ce filtre, cloner un modele donnerait un role portant la cle
      // `modele-...` et l'ecran proposerait d'attribuer un point de depart.
      "select 1 from roles where school = $1 and role_key = $2 and status = 'active' and is_template is not true",
      [school, roleKey],
    );
    return (result.rowCount ?? 0) > 0;
  } catch {
    return false;
  }
}

/**
 * Les droits appliqués à un rôle. `null` en base (ou table absente) ⇒ défauts.
 * Un rôle inconnu de l'école n'obtient rien : la liste blanche est fermée.
 */
export async function effectivePermissions(school: School, roleKey: string): Promise<string[]> {
  if (!(await roleKnown(school, roleKey))) return [];
  if (!(await rolesAvailable())) return permissionsFor(roleKey, null);
  try {
    const row = await pool.query<{ configured: boolean }>(
      "select configured from roles where school = $1 and role_key = $2",
      [school, roleKey],
    );
    const configured = row.rows[0]?.configured === true;
    if (!configured) return permissionsFor(roleKey, null);
    const granted = await pool.query<{ permission: string }>(
      "select permission from role_permissions where school = $1 and role_key = $2",
      [school, roleKey],
    );
    return parsePermissions(granted.rows.map((line) => line.permission));
  } catch {
    // Une base en lecture seule, une table verrouillée : on retombe sur les
    // défauts plutôt que de fermer la plateforme.
    return permissionsFor(roleKey, null);
  }
}

type RoleRow = {
  role_key: string;
  configured: boolean;
  updated_at: string | null;
  display_name?: string | null;
  status?: string;
  is_template?: boolean;
  position?: number;
};

/**
 * Les lignes de `roles`, si la table est là. Deux sélections : la complète
 * (après 0031), puis celle de 0023 si les colonnes ajoutées manquent. `null`
 * quand la table elle-même est absente — l'appelant répond alors les défauts.
 */
async function roleRows(school: School): Promise<RoleRow[] | null> {
  try {
    const full = await pool.query<RoleRow>(
      "select role_key, configured, updated_at, display_name, status, is_template, position from roles where school = $1",
      [school],
    );
    return full.rows;
  } catch {
    try {
      const old = await pool.query<RoleRow>(
        "select role_key, configured, updated_at from roles where school = $1",
        [school],
      );
      return old.rows;
    } catch {
      return null;
    }
  }
}

/**
 * Tous les rôles d'une école, avec leurs droits effectifs.
 *
 * Ordre : les quatre rôles d'origine dans l'ordre de la plateforme, puis les
 * rôles créés par l'école triés par `position` — l'ordre d'affichage ne saute
 * donc pas quand on ajoute un rôle, et il ne dépend pas d'un upsert qui aurait
 * laissé `position` à zéro.
 */
export async function listRoles(school: School): Promise<RoleRecord[]> {
  const fixed = rolesForSchool(school);
  const rows = await roleRows(school);
  if (!rows) {
    return fixed.map((roleKey) => ({
      roleKey, configured: false,
      permissions: permissionsFor(roleKey, null),
      isDefault: true, updatedAt: null,
    }));
  }
  const byKey = new Map(rows.map((row) => [row.role_key, row]));
  // V5-7.04 — les modeles ne sont pas des roles de l'ecole : ils ont leur propre
  // lecture (`listTemplates`) et ne doivent pas apparaitre dans l'editeur de
  // roles, ou l'on croirait pouvoir les attribuer.
  const customs = rows
    .filter((row) => row.is_template !== true)
    .filter((row) => !fixed.includes(row.role_key as (typeof fixed)[number]))
    .sort((a, b) => (a.position ?? 0) - (b.position ?? 0) || a.role_key.localeCompare(b.role_key))
    .map((row) => row.role_key);
  const records: RoleRecord[] = [];
  for (const roleKey of [...fixed, ...customs]) {
    const row = byKey.get(roleKey);
    const configured = row?.configured === true;
    const permissions = configured ? await effectivePermissions(school, roleKey) : permissionsFor(roleKey, null);
    records.push({
      roleKey,
      configured,
      permissions,
      isDefault: !configured,
      updatedAt: row?.updated_at ?? null,
      displayName: row?.display_name ?? null,
      status: row?.status === "archived" ? "archived" : "active",
      isTemplate: row?.is_template === true,
      position: row?.position ?? 0,
    });
  }
  return records;
}

/** Les seuls rôles que la plateforme réserve : on ne les crée ni ne les archive. */
const RESERVED_ROLES = new Set(["admin"]);
const ROLE_KEY_FORMAT = /^[a-z0-9-]{2,40}$/;

/**
 * V5-7.01 (P1b) — Anti-escalade, la règle mère.
 *
 * Nul ne peut accorder un droit qu'il ne détient pas, ni éditer un rôle qui en
 * détient de plus que lui. Sans cette règle, un compte muni de `roles.manage`
 * mais privé des finances se donne `finance.payment` en deux clics : la
 * permission de gérer les rôles devient la permission d'être tout le monde.
 *
 * Elle est ici, dans la couche qui écrit — pas dans l'écran, qui n'est qu'une
 * des portes d'entrée.
 */
async function reachOf(school: School, actor: Actor): Promise<string[]> {
  if (!actor.role) return [];
  return effectivePermissions(school, actor.role);
}

function beyondReach(mine: readonly string[], wanted: readonly string[]): string[] {
  const held = new Set(mine);
  return wanted.filter((key) => !held.has(key));
}

/**
 * Il doit toujours rester **un rôle actif capable de gérer les rôles**. Sans ce
 * garde-fou, la dernière personne pouvant administrer l'école peut se retirer
 * la main, et il ne reste qu'une restauration de base pour revenir en arrière.
 */
async function lastManagerGuard(school: School, target: string, next: readonly string[] | null): Promise<SaveResult | null> {
  if (next?.includes("roles.manage")) return null;
  const roles = await listRoles(school);
  const survivors = roles.filter((role) =>
    role.roleKey !== target
    && role.status !== "archived"
    && role.permissions.includes("roles.manage"),
  );
  if (survivors.length > 0) return null;
  return { ok: false, error: "Il doit rester au moins un rôle capable de gérer les rôles.", status: 409 };
}

/** Combien de comptes portent encore ce rôle ? Un rôle porté ne s'archive pas. */
async function holdersOf(roleKey: string): Promise<number> {
  const queries = [
    "select count(*)::int as n from users where role = $1",
    "select count(*)::int as n from aq_users where role = $1",
    "select count(*)::int as n from school_memberships where role = $1 and status = 'active'",
  ];
  let total = 0;
  for (const query of queries) {
    try {
      const result = await pool.query<{ n: number }>(query, [roleKey]);
      total += result.rows[0]?.n ?? 0;
    } catch {
      // Table absente ou schéma différent : on ne bloque pas là-dessus.
    }
  }
  return total;
}

export type SaveResult =
  | { ok: true; role: RoleRecord; added: string[]; removed: string[] }
  | { ok: false; error: string; status: number };

/**
 * Enregistre les droits d'un rôle. Le journal garde le diff exact.
 *
 * Invariant tenu ici, et pas seulement dans l'écran : **le rôle `admin` garde
 * toujours le droit de gérer les rôles**. Sans cette règle, un administrateur
 * peut se retirer la main et rendre l'école définitivement non administrable —
 * un clic malheureux qui coûterait une restauration de base.
 */
export async function saveRolePermissions(
  school: School,
  roleKey: string,
  permissions: unknown,
  actor: Actor,
): Promise<SaveResult> {
  if (!(await roleKnown(school, roleKey))) return { ok: false, error: "Rôle inconnu pour cette école.", status: 400 };
  if (!(await rolesAvailable())) return { ok: false, error: "Migration 0023 non appliquée.", status: 503 };

  const next = parsePermissions(permissions);
  if (roleKey === "admin" && !next.includes("roles.manage")) {
    return { ok: false, error: "Le rôle administrateur doit conserver « gérer les rôles ».", status: 409 };
  }
  const mine = await reachOf(school, actor);
  const manquants = beyondReach(mine, next);
  if (manquants.length > 0) {
    return { ok: false, error: `Vous ne détenez pas : ${manquants.join(", ")}. Un droit ne s'accorde pas sans l'avoir.`, status: 403 };
  }
  const lastManager = await lastManagerGuard(school, roleKey, next);
  if (lastManager) return lastManager;
  const before = await effectivePermissions(school, roleKey);
  const change = diffPermissions(before, next);

  const client = await pool.connect();
  try {
    await client.query("begin");
    await client.query(
      `insert into roles (school, role_key, configured, updated_at, updated_by)
       values ($1, $2, true, now(), $3)
       on conflict (school, role_key) do update set configured = true, updated_at = now(), updated_by = excluded.updated_by`,
      [school, roleKey, actor.userId],
    );
    await client.query("delete from role_permissions where school = $1 and role_key = $2", [school, roleKey]);
    for (const permission of next) {
      await client.query(
        "insert into role_permissions (school, role_key, permission) values ($1, $2, $3) on conflict do nothing",
        [school, roleKey, permission],
      );
    }
    await client.query("commit");
  } catch (error) {
    await client.query("rollback").catch(() => undefined);
    console.error("Role save failed", error);
    return { ok: false, error: "Enregistrement impossible.", status: 500 };
  } finally {
    client.release();
  }

  await writeAudit({
    school,
    actorUserId: actor.userId,
    actorRole: actor.role,
    action: "role.permissions.updated",
    entityType: "role",
    entityId: null,
    before: { roleKey, permissions: before },
    after: { roleKey, permissions: next },
    reason: null,
    metadata: { added: change.added, removed: change.removed },
  }).catch(() => undefined);

  return {
    ok: true,
    role: { roleKey, configured: true, permissions: next, isDefault: false, updatedAt: new Date().toISOString() },
    added: change.added,
    removed: change.removed,
  };
}

/**
 * Rétablit un rôle sur les défauts de la plateforme.
 *
 * On ne réécrit pas les défauts en dur dans la table : on **efface la
 * configuration** (`configured = false`). C'est la différence entre « ce rôle a
 * les droits du 6.65 » et « ce rôle a, figés, les droits qu'avait la plateforme
 * le jour du clic ». Si les défauts bougent dans une version future, l'école qui
 * a rétabli les défauts les suit ; celle qui a personnalisé garde les siens.
 */
export async function resetRole(school: School, roleKey: string, actor: Actor): Promise<SaveResult> {
  if (!(await roleKnown(school, roleKey))) return { ok: false, error: "Rôle inconnu pour cette école.", status: 400 };
  if (!(await rolesAvailable())) return { ok: false, error: "Migration 0023 non appliquée.", status: 503 };

  const before = await effectivePermissions(school, roleKey);
  const defaults = permissionsFor(roleKey, null);
  // Rétablir les défauts est une écriture comme une autre : elle accorde tout
  // ce que contiennent les défauts, y compris ce que l'acteur n'a pas.
  const mine = await reachOf(school, actor);
  const manquants = beyondReach(mine, defaults);
  if (manquants.length > 0) {
    return { ok: false, error: `Vous ne détenez pas : ${manquants.join(", ")}. Rétablir les défauts les accorderait.`, status: 403 };
  }
  const change = diffPermissions(before, defaults);

  const client = await pool.connect();
  try {
    await client.query("begin");
    await client.query(
      `insert into roles (school, role_key, configured, updated_at, updated_by)
       values ($1, $2, false, now(), $3)
       on conflict (school, role_key) do update set configured = false, updated_at = now(), updated_by = excluded.updated_by`,
      [school, roleKey, actor.userId],
    );
    await client.query("delete from role_permissions where school = $1 and role_key = $2", [school, roleKey]);
    await client.query("commit");
  } catch (error) {
    await client.query("rollback").catch(() => undefined);
    console.error("Role reset failed", error);
    return { ok: false, error: "Enregistrement impossible.", status: 500 };
  } finally {
    client.release();
  }

  await writeAudit({
    school,
    actorUserId: actor.userId,
    actorRole: actor.role,
    action: "role.permissions.reset",
    entityType: "role",
    entityId: null,
    before: { roleKey, permissions: before },
    after: { roleKey, permissions: defaults },
    reason: null,
    metadata: { added: change.added, removed: change.removed },
  }).catch(() => undefined);

  return {
    ok: true,
    role: { roleKey, configured: false, permissions: defaults, isDefault: true, updatedAt: new Date().toISOString() },
    added: change.added,
    removed: change.removed,
  };
}

// ============================================================================
// V5-7.01 (M1, P1b) — LES RÔLES PERSONNALISÉS
//
// 0031 a ouvert la base : une école peut avoir « comptable » ou « secrétaire ».
// Ce bloc donne les quatre gestes qui vont avec — créer, dupliquer, archiver,
// rétablir — chacun avec les mêmes gardes que l'enregistrement des droits :
//
//   * **anti-escalade** — on ne donne pas un droit qu'on n'a pas, et on ne
//     touche pas à un rôle plus puissant que soi ;
//   * **dernier gestionnaire** — il reste toujours un rôle actif pour gérer les
//     rôles ;
//   * **rôle porté** — un rôle que des comptes portent encore ne s'archive pas ;
//     il faut d'abord les déplacer. L'archive n'est pas une suppression, mais
//     elle ne doit pas laisser trente comptes sans droits du jour au lendemain.
//
// Chaque geste écrit dans `school_audit_log`, avec le rôle visé et le diff.
// ============================================================================

export type NewRole = {
  key: unknown;
  displayName?: unknown;
  description?: unknown;
  permissions?: unknown;
};

/** Le nom affiché : borne la longueur, refuse le vide. `null` = dictionnaire. */
function cleanLabel(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed.slice(0, 80) : null;
}

/** Valide une clé neuve : format, réservé, déjà pris. `null` = acceptée. */
async function checkRoleKey(school: School, raw: unknown): Promise<{ key: string } | { error: SaveResult }> {
  const key = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  if (!ROLE_KEY_FORMAT.test(key)) {
    return { error: { ok: false, error: "Clé de rôle invalide : 2 à 40 caractères, minuscules, chiffres et tirets.", status: 400 } };
  }
  if (RESERVED_ROLES.has(key)) {
    return { error: { ok: false, error: "Ce rôle est réservé par la plateforme.", status: 409 } };
  }
  if (await roleKnown(school, key)) {
    return { error: { ok: false, error: "Un rôle porte déjà cette clé.", status: 409 } };
  }
  // Une clé archivée reste prise : la réutiliser ferait revivre l'historique
  // d'un autre rôle sous un nom neuf.
  if (await roleArchivedInBase(school, key)) {
    return { error: { ok: false, error: "Cette clé appartient à un rôle archivé. Rétablissez-le, ou choisissez une autre clé.", status: 409 } };
  }
  return { key };
}

/**
 * Les droits **enregistrés**, sans la garde d'existence.
 *
 * `effectivePermissions` répond `[]` pour un rôle archivé — c'est juste pour
 * décider d'un accès, faux pour lire ce qu'on va rétablir. Rétablir un rôle avec
 * zéro droit parce qu'il était archivé au moment de la lecture serait une perte
 * silencieuse : la ligne revient, les droits non.
 */
async function storedPermissions(school: School, roleKey: string): Promise<string[]> {
  try {
    const rows = await pool.query<{ permission: string }>(
      "select permission from role_permissions where school = $1 and role_key = $2",
      [school, roleKey],
    );
    return parsePermissions(rows.rows.map((row) => row.permission));
  } catch {
    return [];
  }
}

async function roleArchivedInBase(school: School, roleKey: string): Promise<boolean> {
  if (!(await rolesAvailable())) return false;
  try {
    const result = await pool.query(
      "select 1 from roles where school = $1 and role_key = $2 and status = 'archived'",
      [school, roleKey],
    );
    return (result.rowCount ?? 0) > 0;
  } catch {
    return false;
  }
}

/** Insère le rôle et ses droits, en une transaction. */
async function insertRole(
  school: School,
  roleKey: string,
  permissions: string[],
  actor: Actor,
  extra: { displayName: string | null; description: string | null; template?: boolean },
): Promise<boolean> {
  const client = await pool.connect();
  try {
    const next = await client.query<{ position: number }>(
      "select coalesce(max(position), 0) + 1 as position from roles where school = $1",
      [school],
    );
    await client.query("begin");
    await client.query(
      `insert into roles (school, role_key, display_name, description, configured, updated_at, updated_by, status, is_template, position)
       values ($1, $2, $3, $4, true, now(), $5, 'active', $6, $7)`,
      [school, roleKey, extra.displayName, extra.description, actor.userId, extra.template === true, next.rows[0]?.position ?? 1],
    );
    for (const permission of permissions) {
      await client.query(
        "insert into role_permissions (school, role_key, permission) values ($1, $2, $3) on conflict do nothing",
        [school, roleKey, permission],
      );
    }
    await client.query("commit");
    return true;
  } catch (error) {
    await client.query("rollback").catch(() => undefined);
    console.error("Role create failed", error);
    return false;
  } finally {
    client.release();
  }
}

/**
 * Crée un rôle. Les droits demandés sont passés au crible : inconnus retirés
 * par le catalogue, hors de portée de l'acteur refusés.
 */
export async function createRole(school: School, input: NewRole, actor: Actor): Promise<SaveResult> {
  if (!(await rolesAvailable())) return { ok: false, error: "Migration 0023 non appliquée.", status: 503 };
  const checked = await checkRoleKey(school, input.key);
  if ("error" in checked) return checked.error;
  const roleKey = checked.key;

  const permissions = parsePermissions(input.permissions);
  const mine = await reachOf(school, actor);
  const manquants = beyondReach(mine, permissions);
  if (manquants.length > 0) {
    return { ok: false, error: `Vous ne détenez pas : ${manquants.join(", ")}. Un droit ne s'accorde pas sans l'avoir.`, status: 403 };
  }

  const displayName = cleanLabel(input.displayName);
  const description = cleanLabel(input.description);
  if (!(await insertRole(school, roleKey, permissions, actor, { displayName, description }))) {
    return { ok: false, error: "Création impossible.", status: 500 };
  }

  await writeAudit({
    school,
    actorUserId: actor.userId,
    actorRole: actor.role,
    action: "role.created",
    entityType: "role",
    entityId: null,
    before: null,
    after: { roleKey, displayName, permissions },
    reason: null,
    metadata: { created: roleKey },
  }).catch(() => undefined);

  return {
    ok: true,
    role: { roleKey, configured: true, permissions, isDefault: false, updatedAt: new Date().toISOString(), displayName, status: "active", isTemplate: false },
    added: permissions,
    removed: [],
  };
}

/**
 * Duplique un rôle existant. C'est le geste qui rend le catalogue utilisable :
 * la direction part d'un modèle proche et retire deux droits, au lieu de cocher
 * cinquante-six cases.
 *
 * Le rôle source doit être **entièrement dans la portée** de l'acteur : cloner
 * un rôle plus puissant que soi serait la porte dérobée de l'anti-escalade.
 */
export async function duplicateRole(school: School, sourceKey: string, input: NewRole, actor: Actor): Promise<SaveResult> {
  if (!(await rolesAvailable())) return { ok: false, error: "Migration 0023 non appliquée.", status: 503 };
  if (!(await roleKnown(school, sourceKey))) return { ok: false, error: "Rôle source inconnu pour cette école.", status: 400 };

  const checked = await checkRoleKey(school, input.key);
  if ("error" in checked) return checked.error;
  const roleKey = checked.key;

  const mine = await reachOf(school, actor);
  const source = await effectivePermissions(school, sourceKey);
  const trop = beyondReach(mine, source);
  if (trop.length > 0) {
    return { ok: false, error: `Le rôle ${sourceKey} détient ${trop.join(", ")}, que vous n'avez pas : il ne se duplique pas.`, status: 403 };
  }

  const displayName = cleanLabel(input.displayName) ?? `${sourceKey} (copie)`;
  if (!(await insertRole(school, roleKey, source, actor, { displayName, description: null }))) {
    return { ok: false, error: "Duplication impossible.", status: 500 };
  }

  await writeAudit({
    school,
    actorUserId: actor.userId,
    actorRole: actor.role,
    action: "role.duplicated",
    entityType: "role",
    entityId: null,
    before: null,
    after: { roleKey, displayName, permissions: source },
    reason: null,
    metadata: { from: sourceKey },
  }).catch(() => undefined);

  return {
    ok: true,
    role: { roleKey, configured: true, permissions: source, isDefault: false, updatedAt: new Date().toISOString(), displayName, status: "active", isTemplate: false },
    added: source,
    removed: [],
  };
}

/**
 * Archive un rôle. Trois refus, dans cet ordre :
 *
 *  1. **réservé** — `admin` ne s'archive pas : c'est le nom que le code et les
 *     autres écoles connaissent ;
 *  2. **encore porté** — des comptes le portent : les archiver les priverait de
 *     tout droit sans prévenir. On les déplace d'abord ;
 *  3. **dernier gestionnaire** — archiver le dernier rôle qui gère les rôles
 *     fermerait la porte derrière soi.
 */
export async function archiveRole(school: School, roleKey: string, actor: Actor): Promise<SaveResult> {
  if (!(await rolesAvailable())) return { ok: false, error: "Migration 0023 non appliquée.", status: 503 };
  if (!(await roleKnown(school, roleKey))) return { ok: false, error: "Rôle inconnu pour cette école.", status: 400 };
  if (RESERVED_ROLES.has(roleKey)) return { ok: false, error: "Ce rôle est réservé : il ne s'archive pas.", status: 409 };

  const mine = await reachOf(school, actor);
  const before = await storedPermissions(school, roleKey);
  const trop = beyondReach(mine, before);
  if (trop.length > 0) {
    return { ok: false, error: `Ce rôle détient ${trop.join(", ")}, que vous n'avez pas : il ne s'archive pas.`, status: 403 };
  }

  const holders = await holdersOf(roleKey);
  if (holders > 0) {
    return {
      ok: false,
      error: `Ce rôle est encore porté par ${holders} compte(s). Donnez-leur un autre rôle avant de l'archiver.`,
      status: 409,
    };
  }

  const lastManager = await lastManagerGuard(school, roleKey, []);
  if (lastManager) return lastManager;

  try {
    await pool.query(
      "update roles set status = 'archived', updated_at = now(), updated_by = $3 where school = $1 and role_key = $2",
      [school, roleKey, actor.userId],
    );
  } catch (error) {
    console.error("Role archive failed", error);
    return { ok: false, error: "Archivage impossible.", status: 500 };
  }

  await writeAudit({
    school,
    actorUserId: actor.userId,
    actorRole: actor.role,
    action: "role.archived",
    entityType: "role",
    entityId: null,
    before: { roleKey, status: "active", permissions: before },
    after: { roleKey, status: "archived" },
    reason: null,
    metadata: { archived: roleKey },
  }).catch(() => undefined);

  return {
    ok: true,
    role: { roleKey, configured: true, permissions: before, isDefault: false, updatedAt: new Date().toISOString(), status: "archived" },
    added: [],
    removed: [],
  };
}

/**
 * Rétablit un rôle archivé. L'anti-escalade s'applique : on ne rouvre pas un
 * rôle qui détient des droits qu'on n'a pas, sinon archiver puis rétablir
 * deviendrait un moyen d'attribuer ce qu'on ne peut pas accorder.
 */
export async function restoreRole(school: School, roleKey: string, actor: Actor): Promise<SaveResult> {
  if (!(await rolesAvailable())) return { ok: false, error: "Migration 0023 non appliquée.", status: 503 };
  if (!(await roleArchivedInBase(school, roleKey))) {
    return { ok: false, error: "Aucun rôle archivé de ce nom.", status: 400 };
  }

  const permissions = await storedPermissions(school, roleKey);
  const mine = await reachOf(school, actor);
  const trop = beyondReach(mine, permissions);
  if (trop.length > 0) {
    return { ok: false, error: `Ce rôle détient ${trop.join(", ")}, que vous n'avez pas : il ne se rétablit pas.`, status: 403 };
  }

  try {
    await pool.query(
      "update roles set status = 'active', updated_at = now(), updated_by = $3 where school = $1 and role_key = $2",
      [school, roleKey, actor.userId],
    );
  } catch (error) {
    console.error("Role restore failed", error);
    return { ok: false, error: "Rétablissement impossible.", status: 500 };
  }

  await writeAudit({
    school,
    actorUserId: actor.userId,
    actorRole: actor.role,
    action: "role.restored",
    entityType: "role",
    entityId: null,
    before: { roleKey, status: "archived" },
    after: { roleKey, status: "active", permissions },
    reason: null,
    metadata: { restored: roleKey },
  }).catch(() => undefined);

  return {
    ok: true,
    role: { roleKey, configured: true, permissions, isDefault: false, updatedAt: new Date().toISOString(), status: "active" },
    added: [],
    removed: [],
  };
}

// ============================================================================
// V5-7.04 (M1, 0034) -- LES MODELES ET LES AFFECTATIONS, EN LECTURE
//
// L'ecriture des affectations (qui travaille ou) viendra avec l'ecran de
// direction : elle demande les memes gardes que les roles -- anti-escalade,
// dernier gestionnaire -- plus une regle propre, « on n'affecte que dans un
// programme ou l'on peut deja agir ». Tant que l'ecran n'existe pas, ces deux
// lectures suffisent a le construire et a le tester.
// ============================================================================

/** Un modele de role : un point de depart a cloner, jamais a attribuer. */
export type RoleTemplate = {
  roleKey: string;
  displayName: string;
  permissions: string[];
};

/**
 * Les modeles proposes par la plateforme pour cette ecole.
 *
 * Lisibles meme si 0034 n'est pas appliquee : la requete echoue alors sur la
 * colonne `is_template`, et l'on repond une liste vide -- un ecran de roles qui
 * affiche « aucun modele » vaut mieux qu'un ecran en erreur.
 */
export async function listTemplates(school: School): Promise<RoleTemplate[]> {
  if (!(await rolesAvailable())) return [];
  try {
    const rows = await pool.query<{ role_key: string; display_name: string | null; permission: string | null }>(
      `select r.role_key, r.display_name, rp.permission
         from roles r
         left join role_permissions rp on rp.school = r.school and rp.role_key = r.role_key
        where r.school = $1 and r.is_template = true
        order by r.position, r.role_key, rp.permission`,
      [school],
    );
    const parCle = new Map<string, RoleTemplate>();
    // `rows` est un QueryResult : il se parcourt par `.rows`. Le parcourir
    // directement ne levait rien a l'execution (le resultat est iterable en
    // pratique) mais TypeScript refusait -- et un refus de compilation qui
    // traine finit par etre ignore.
    for (const row of rows.rows) {
      const courant = parCle.get(row.role_key) ?? {
        roleKey: row.role_key,
        displayName: row.display_name ?? row.role_key,
        permissions: [],
      };
      if (row.permission) courant.permissions.push(row.permission);
      parCle.set(row.role_key, courant);
    }
    return [...parCle.values()].map((modele) => ({
      ...modele,
      permissions: parsePermissions(modele.permissions),
    }));
  } catch {
    return [];
  }
}

/** Une affectation telle qu'elle se lit : un programme, un role, une portee. */
export type RoleAssignment = {
  id: number;
  programKey: string;
  roleKey: string;
  status: "active" | "suspended" | "revoked";
  scopes: { type: string; ref: string }[];
};

/**
 * Les affectations d'un compte, tous programmes confondus.
 *
 * C'est la reponse a la decision de la direction : **plusieurs lignes** pour un
 * meme compte. Un compte qui n'a rien dans `role_assignments` renvoie un tableau
 * vide, et c'est la session heritee qui decide encore -- jusqu'au cutover.
 */
export async function assignmentsOf(platformUserId: string): Promise<RoleAssignment[]> {
  if (!(await rolesAvailable())) return [];
  try {
    const rows = await pool.query<{
      id: number; program_key: string; role_key: string; status: string;
      scope_type: string | null; scope_ref: string | null;
    }>(
      `select a.id, p.key as program_key, a.role_key, a.status,
              s.scope_type, s.scope_ref
         from role_assignments a
         join programs p on p.id = a.program_id
         left join role_assignment_scopes s on s.assignment_id = a.id
        where a.platform_user_id = $1
        order by p.position, a.role_key, s.scope_type, s.scope_ref`,
      [platformUserId],
    );
    const parId = new Map<number, RoleAssignment>();
    for (const row of rows.rows) {
      const courant = parId.get(row.id) ?? {
        id: row.id,
        programKey: row.program_key,
        roleKey: row.role_key,
        status: row.status as RoleAssignment["status"],
        scopes: [],
      };
      if (row.scope_type && row.scope_ref) courant.scopes.push({ type: row.scope_type, ref: row.scope_ref });
      parId.set(row.id, courant);
    }
    return [...parId.values()];
  } catch {
    // 0034 non appliquee : la base n'a pas `role_assignments`.
    return [];
  }
}
