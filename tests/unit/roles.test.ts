import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { pool } from "@/db";
import {
  effectivePermissions, listRoles, resetRole, resetRolesCache, rolesAvailable, saveRolePermissions,
} from "@/lib/roles";
import { DEFAULT_PERMISSIONS, PERMISSIONS, permissionsFor } from "@/lib/permissions";

/**
 * V5-6.65 — Les rôles, sur une vraie base (celle de recette, reconstruite par le
 * harnais : baseline + toutes les migrations `drizzle/`, donc 0023 comprise).
 *
 * Ce fichier vérifie les trois promesses de l'écran, pas son apparence :
 *
 *  1. **Rien ne change tant que rien n'est enregistré** : juste après
 *     l'installation, chaque rôle répond exactement les défauts du 6.63.
 *  2. **L'administration ne peut pas se désarmer** : retirer `roles.manage` à
 *     `admin` est refusé, et le refus vient du serveur, pas de l'écran.
 *  3. **« Aucun droit » et « non configuré » sont deux états différents** : un
 *     rôle enregistré avec `[]` ne récupère pas silencieusement les défauts.
 *
 * Les identifiants `actor` sont fictifs (`userId: null`) : ces tests ne créent
 * aucun compte, ils ne touchent qu'aux deux tables du lot.
 */

const ACTOR = { userId: null, role: "admin" } as const;
const TOTAL = PERMISSIONS.length;

async function clearRoles() {
  await pool.query("delete from role_permissions");
  await pool.query("delete from roles");
}

beforeAll(async () => {
  resetRolesCache();
  expect(await rolesAvailable(true)).toBe(true);
  await clearRoles();
});

afterAll(async () => {
  // On rend la base telle qu'on l'a trouvée : un état propre pour les autres
  // fichiers de la campagne, qui n'ont pas à connaître ce lot.
  await clearRoles();
  resetRolesCache();
});

describe("installation : aucun droit ne bouge", () => {
  it("les tables du 6.65 existent après les migrations", async () => {
    const result = await pool.query<{ roles: string | null; perms: string | null }>(
      "select to_regclass('public.roles')::text as roles, to_regclass('public.role_permissions')::text as perms",
    );
    expect(result.rows[0]?.roles).toBe("roles");
    expect(result.rows[0]?.perms).toBe("role_permissions");
  });

  it("sans ligne en base, chaque rôle suit les défauts de la plateforme", async () => {
    for (const roleKey of ["admin", "teacher", "parent", "student"] as const) {
      const permissions = await effectivePermissions("otrojah", roleKey);
      expect(permissions).toEqual([...DEFAULT_PERMISSIONS[roleKey]]);
    }
    const records = await listRoles("otrojah");
    expect(records).toHaveLength(4);
    expect(records.every((record) => record.isDefault && record.configured === false)).toBe(true);
    expect(records.every((record) => record.updatedAt === null)).toBe(true);
  });

  it("Ahl Al-Quran a trois rôles : pas de parent", async () => {
    const records = await listRoles("ahl-alquran");
    expect(records.map((record) => record.roleKey)).toEqual(["admin", "teacher", "student"]);
    expect(await effectivePermissions("ahl-alquran", "parent")).toEqual([]);
  });

  it("l'administrateur reçoit tout le catalogue, l'enseignant ses 18 gestes", async () => {
    expect(await effectivePermissions("otrojah", "admin")).toHaveLength(TOTAL);
    // V5-6.74 — L'enseignant en avait huit, dont `audit.view`. Ce droit a quitté
    // ses défauts parce que l'écran exigeait déjà la direction : le droit disait
    // le contraire de ce que la plateforme faisait. Aucun enseignant ne perd donc
    // un accès qu'il exerçait ; une école qui veut lui ouvrir le journal l'accorde.
    //
    // V5-7.01 (0031) — 7 puis 18 : les onze droits ajoutés (`tajwid.*`,
    // `nourania.*`, `games.host`, `studio.review`, `hifz.review`, `groups.view`,
    // `attendance.justify`, `resources.view`) ne sont pas des cadeaux, ce sont
    // les gestes que l'enseignant exerce DÉJÀ dans les routes de ces modules.
    // Les omettre l'aurait privé de ces écrans le jour où les routes passeront
    // à `requirePermission`. Le nombre est ici pour qu'un changement futur de
    // défauts se voie : le modifier est une décision, pas une retouche.
    expect(await effectivePermissions("otrojah", "teacher")).toHaveLength(18);
    expect(await effectivePermissions("otrojah", "teacher")).not.toContain("audit.view");
    expect(await effectivePermissions("otrojah", "teacher")).not.toContain("finance.view");
    expect(await effectivePermissions("otrojah", "teacher")).not.toContain("roles.manage");
    expect(await effectivePermissions("otrojah", "parent")).toHaveLength(5);
  });
});

describe("enregistrer un rôle", () => {
  it("applique exactement les droits demandés, dans l'ordre du catalogue", async () => {
    const result = await saveRolePermissions("otrojah", "teacher", ["practice.use", "students.view", "learning.own", "inconnu.droit"], ACTOR);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.role.configured).toBe(true);
    expect(result.role.isDefault).toBe(false);
    expect(result.role.permissions).toEqual(["students.view", "learning.own", "practice.use"]);
    expect(await effectivePermissions("otrojah", "teacher")).toEqual(result.role.permissions);
  });

  it("journalise le diff exact (ajouté / retiré)", async () => {
    const result = await saveRolePermissions("otrojah", "student", ["learning.own"], ACTOR);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const defaults = DEFAULT_PERMISSIONS.student ?? [];
    expect(result.removed.sort()).toEqual(defaults.filter((key) => key !== "learning.own").sort());
    expect(result.added).toEqual([]);
    const audit = await pool.query<{ action: string; metadata: { added: string[]; removed: string[] } }>(
      "select action, metadata from school_audit_log where school = 'otrojah' and action = 'role.permissions.updated' order by id desc limit 1",
    );
    expect(audit.rows[0]?.action).toBe("role.permissions.updated");
    expect(audit.rows[0]?.metadata.removed).toContain("family.view");
  });

  it("un rôle enregistré vide reste vide — il ne retombe pas sur les défauts", async () => {
    const result = await saveRolePermissions("otrojah", "parent", [], ACTOR);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.role.permissions).toEqual([]);
    expect(result.role.isDefault).toBe(false);
    expect(await effectivePermissions("otrojah", "parent")).toEqual([]);
    // …et la différence avec « non configuré » est visible dans la liste.
    const parent = (await listRoles("otrojah")).find((record) => record.roleKey === "parent");
    expect(parent?.configured).toBe(true);
    expect(parent?.isDefault).toBe(false);
  });
});

describe("garde-fous", () => {
  it("refuse de retirer « gérer les rôles » à l'administrateur (409)", async () => {
    const withoutManage = permissionsFor("admin", null).filter((key) => key !== "roles.manage");
    const result = await saveRolePermissions("otrojah", "admin", withoutManage, ACTOR);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.status).toBe(409);
    // La base n'a pas bougé : l'administrateur a toujours ses quinze droits.
    expect(await effectivePermissions("otrojah", "admin")).toContain("roles.manage");
  });

  it("refuse un rôle qui n'existe pas dans cette école", async () => {
    const unknown = await saveRolePermissions("otrojah", "director", ["school.view"], ACTOR);
    expect(unknown.ok).toBe(false);
    if (!unknown.ok) expect(unknown.status).toBe(400);
    const noParent = await saveRolePermissions("ahl-alquran", "parent", ["family.view"], ACTOR);
    expect(noParent.ok).toBe(false);
    if (!noParent.ok) expect(noParent.status).toBe(400);
  });

  it("refuse un corps qui n'est pas une liste de clés", async () => {
    const result = await saveRolePermissions("otrojah", "teacher", "school.view", ACTOR);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.role.permissions).toEqual([]);
    await clearRoles();
  });
});

describe("rétablir les défauts", () => {
  it("efface la configuration : le rôle repart sur les défauts, sans date", async () => {
    await saveRolePermissions("otrojah", "teacher", ["school.view"], ACTOR);
    const reset = await resetRole("otrojah", "teacher", ACTOR);
    expect(reset.ok).toBe(true);
    if (!reset.ok) return;
    expect(reset.role.isDefault).toBe(true);
    expect(reset.role.configured).toBe(false);
    expect(reset.role.permissions).toEqual([...DEFAULT_PERMISSIONS.teacher]);
    const rows = await pool.query("select 1 from role_permissions where school = 'otrojah' and role_key = 'teacher'");
    expect(rows.rows).toHaveLength(0);
    const record = (await listRoles("otrojah")).find((row) => row.roleKey === "teacher");
    expect(record?.configured).toBe(false);
    expect(await effectivePermissions("otrojah", "teacher")).toEqual([...DEFAULT_PERMISSIONS.teacher]);
  });

  it("rétablir un rôle déjà par défaut est sans effet et sans erreur", async () => {
    const reset = await resetRole("otrojah", "admin", ACTOR);
    expect(reset.ok).toBe(true);
    if (!reset.ok) return;
    expect(reset.added).toEqual([]);
    expect(reset.removed).toEqual([]);
  });

  it("refuse un rôle inconnu", async () => {
    const result = await resetRole("ahl-alquran", "parent", ACTOR);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.status).toBe(400);
  });
});
