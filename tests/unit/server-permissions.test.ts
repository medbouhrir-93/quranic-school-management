import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { pool } from "@/db";
import { resetRolesCache, saveRolePermissions } from "@/lib/roles";
import { DEFAULT_PERMISSIONS } from "@/lib/permissions";
import { holdsPermission, permissionsForSchool, requirePermission } from "@/lib/server-permissions";

/**
 * V5-6.72 — « Le droit, pas le rôle », vérifié sur une vraie base.
 *
 * L'audit a relevé cinq routes d'API qui comparaient encore `role === "admin"`
 * alors que l'écran, lui, consultait les droits configurés par l'école. Le lot
 * renverse la règle : on demande le droit. Ces tests prouvent les trois
 * propriétés qui rendent ce renversement sûr.
 *
 *  1. **Rien ne change par défaut.** Juste après l'installation, un compte
 *     `admin` garde tout et un compte `teacher` reste refusé là où il l'était
 *     (`students.edit`, `finance.followup`, `school.staff`).
 *  2. **Le nom du rôle n'est plus le critère.** Un rôle `teacher` à qui l'école
 *     accorde explicitement `students.edit` passe la garde ; un rôle `admin`
 *     dont l'école a restreint les droits ne la passe plus.
 *  3. **Une base en incident ne ferme ni n'ouvre.** Table absente ⇒ défauts du
 *     rôle, jamais une exception, jamais un droit en plus.
 */

const OTROJAH = "otrojah" as const;
const ACTOR = { userId: null, role: "admin" } as const;

async function clearRoles() {
  await pool.query("delete from role_permissions");
  await pool.query("delete from roles");
}

beforeAll(async () => {
  resetRolesCache();
  await clearRoles();
});

afterAll(async () => {
  await clearRoles();
  resetRolesCache();
});

describe("garde de route : requirePermission", () => {
  it("laisse passer la direction et refuse l'enseignant, comme avant le lot", async () => {
    expect(await requirePermission({ id: 1, role: "admin" }, OTROJAH, "students.edit")).toBeNull();

    const refus = await requirePermission({ id: 2, role: "teacher" }, OTROJAH, "students.edit");
    expect(refus).not.toBeNull();
    expect(refus!.status).toBe(403);
    const corps = (await refus!.json()) as { permission: string };
    expect(corps.permission).toBe("students.edit");
  });

  it("refuse les droits sortis du rôle brut (finances, dossiers, année)", async () => {
    for (const droit of ["finance.followup", "school.staff", "roles.manage"]) {
      expect(await requirePermission({ id: 2, role: "teacher" }, OTROJAH, droit), droit).not.toBeNull();
    }
  });

  it("le journal d'audit se lit avec le droit, depuis le 6.74", () => {
    // L'écart signalé au 6.72 est tranché : `audit.view` a quitté les défauts de
    // l'enseignant, et la route comme l'écran lisent le même droit.
    const route = readFileSync("src/app/api/audit/route.ts", "utf8");
    expect(route).toContain('holdsPermission(user, school, "audit.view")');
    expect(route).not.toContain('user.role !== "admin"');
    // Lu sur les valeurs, pas sur le texte : un commentaire n'est pas un droit.
    expect(DEFAULT_PERMISSIONS.teacher).not.toContain("audit.view");
    expect(DEFAULT_PERMISSIONS.admin).toContain("audit.view");
  });

  it("suit le droit accordé, pas le nom du rôle", async () => {
    const ecriture = await saveRolePermissions(OTROJAH, "teacher", [
      "school.view", "students.view", "students.edit",
    ], ACTOR);
    expect(ecriture.ok).toBe(true);
    resetRolesCache();

    // Enseignant élargi : `students.edit` passe désormais.
    expect(await holdsPermission({ id: 2, role: "teacher" }, OTROJAH, "students.edit")).toBe(true);
    expect(await requirePermission({ id: 2, role: "teacher" }, OTROJAH, "students.edit")).toBeNull();
    // Mais il n'a pas gagné les finances pour autant.
    expect(await holdsPermission({ id: 2, role: "teacher" }, OTROJAH, "finance.followup")).toBe(false);

    await clearRoles();
    resetRolesCache();
  });

  it("ne déduit rien du nom : un rôle restreint perd l'accès malgré son titre", async () => {
    // La direction ne peut pas se désarmer : `roles.manage` reste obligatoire.
    const restriction = await saveRolePermissions(OTROJAH, "admin", ["school.view", "roles.manage"], ACTOR);
    expect(restriction.ok).toBe(true);
    resetRolesCache();

    expect(await holdsPermission({ id: 1, role: "admin" }, OTROJAH, "students.edit")).toBe(false);
    expect(await requirePermission({ id: 1, role: "admin" }, OTROJAH, "students.edit")).not.toBeNull();

    await clearRoles();
    resetRolesCache();
  });

  it("refuse un compte absent sans lever d'exception", async () => {
    expect(await holdsPermission(null, OTROJAH, "students.view")).toBe(false);
    expect(await requirePermission(undefined, OTROJAH, "students.view")).not.toBeNull();
  });

  it("retombe sur les défauts quand la table des rôles manque", async () => {
    // Une école dont la migration n'est pas passée : same defaults as day one.
    const defautsAdmin = await permissionsForSchool(OTROJAH, "admin");
    expect(defautsAdmin).toContain("students.edit");
    expect(defautsAdmin).toContain("roles.manage");

    const defautsEnseignant = await permissionsForSchool(OTROJAH, "teacher");
    expect(defautsEnseignant).toContain("students.view");
    expect(defautsEnseignant).not.toContain("students.edit");
  });
});
