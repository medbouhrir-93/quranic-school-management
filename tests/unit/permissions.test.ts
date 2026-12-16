import { describe, expect, it } from "vitest";
import {
  AHL_ROLES, DEFAULT_PERMISSIONS, OTROJAH_ROLES, PERMISSIONS, PERMISSION_KEYS,
  diffPermissions, hasPermission, isDefault, parsePermissions, permissionGroups,
  permissionsFor, rolesForSchool, summarize,
} from "@/lib/permissions";
import { groupsForRole, type NavRole } from "@/lib/navigation";

/**
 * V5-6.65 — Le catalogue des droits.
 *
 * Deux choses ne doivent jamais arriver :
 *
 *  1. **ce lot change les droits en silence** — installer 6.65 ne doit pas donner
 *     un écran de plus à un enseignant ni en retirer un à un parent ;
 *  2. **une clé inconnue ouvre quelque chose** — le catalogue est une liste
 *     blanche, pas une liste noire.
 */

const ROLES: NavRole[] = ["admin", "teacher", "parent", "student"];

describe("le catalogue", () => {
  it("a des clés uniques, groupées, avec un libellé et une ligne d'explication", () => {
    const keys = PERMISSIONS.map((permission) => permission.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys.length).toBe(PERMISSION_KEYS.length);
    for (const permission of PERMISSIONS) {
      expect(permission.label.length).toBeGreaterThan(3);
      expect(permission.hint.length).toBeGreaterThan(3);
      expect(["pilotage", "eleves", "pedagogie", "argent", "administration"]).toContain(permission.group);
    }
  });

  it("se présente en groupes complets — aucun droit orphelin", () => {
    const groups = permissionGroups();
    const total = groups.reduce((sum, group) => sum + group.items.length, 0);
    expect(total).toBe(PERMISSIONS.length);
    for (const group of groups) expect(group.items.length).toBeGreaterThan(0);
  });
});

describe("les défauts reproduisent la plateforme d'avant", () => {
  it("la direction a tous les droits", () => {
    expect(permissionsFor("admin", null)).toEqual([...PERMISSION_KEYS]);
  });

  it("un enseignant tient ses classes, sans l'argent ni la gestion des rôles", () => {
    const teacher = permissionsFor("teacher", null);
    expect(teacher).toContain("teaching.manage");
    expect(teacher).toContain("attendance.manage");
    expect(teacher).toContain("students.view");
    expect(teacher).toContain("school.view");
    expect(teacher).not.toContain("finance.view");
    expect(teacher).not.toContain("finance.edit");
    expect(teacher).not.toContain("roles.manage");
    expect(teacher).not.toContain("students.edit");
  });

  it("une famille voit son enfant, pas le registre de l'école", () => {
    for (const role of ["parent", "student"]) {
      const granted = permissionsFor(role, null);
      expect(granted).toContain("family.view");
      expect(granted).toContain("learning.own");
      expect(granted).not.toContain("students.view");
      expect(granted).not.toContain("school.view");
      expect(granted).not.toContain("finance.view");
    }
  });

  it("les droits par défaut rendent exactement la navigation du lot 6.63", () => {
    // C'est le garde-fou du lot : si un défaut change, ce test tombe et l'on sait
    // que la navigation a bougé sans décision explicite.
    // V5-6.72 — deux diapositives devenues sections : 8 / 6 / 6 / 6.
    const sizes: Record<NavRole, number> = { admin: 8, teacher: 6, parent: 6, student: 6 };
    for (const role of ROLES) {
      expect(groupsForRole(role).length, role).toBe(sizes[role]);
    }
  });
});

describe("un rôle configuré", () => {
  it("suivant les droits enregistrés, pas les défauts", () => {
    const stored = ["family.view", "learning.own"];
    expect(permissionsFor("parent", stored)).toEqual(["family.view", "learning.own"]);
    expect(isDefault("parent", stored)).toBe(false);
    expect(isDefault("parent", null)).toBe(true);
  });

  it("un rôle configuré sans aucun droit est respecté (et distinct de « défauts »)", () => {
    expect(permissionsFor("teacher", [])).toEqual([]);
    expect(isDefault("teacher", [])).toBe(false);
    expect(hasPermission([], "students.view")).toBe(false);
  });

  it("ignore une clé inconnue : la liste blanche est fermée", () => {
    expect(parsePermissions(["finance.view", "superadmin", 42, null, " finance.view "])).toEqual(["finance.view"]);
    expect(parsePermissions("finance.view")).toEqual([]);
    expect(parsePermissions(undefined)).toEqual([]);
  });

  it("garde l'ordre du catalogue, pour un affichage stable", () => {
    expect(parsePermissions(["roles.manage", "school.view"])).toEqual(["school.view", "roles.manage"]);
  });
});

describe("diff et résumé", () => {
  it("dit ce qui a été ajouté et retiré, dans l'ordre du catalogue", () => {
    const change = diffPermissions(
      ["students.view", "attendance.manage"],
      ["students.view", "finance.view"],
    );
    expect(change.added).toEqual(["finance.view"]);
    expect(change.removed).toEqual(["attendance.manage"]);
  });

  it("un compteur qui ne dépasse jamais le total", () => {
    expect(summarize([...PERMISSION_KEYS, "inconnu"])).toEqual({ granted: PERMISSION_KEYS.length, total: PERMISSION_KEYS.length });
    expect(summarize([])).toEqual({ granted: 0, total: PERMISSION_KEYS.length });
  });
});

describe("les rôles par école", () => {
  it("parent n'existe pas côté Ahl Al-Quran", () => {
    expect(rolesForSchool("otrojah")).toEqual([...OTROJAH_ROLES]);
    expect(rolesForSchool("ahl-alquran")).toEqual([...AHL_ROLES]);
    expect(rolesForSchool("ahl-alquran")).not.toContain("parent");
  });

  it("les trois rôles d'Ahl Al-Quran ont des défauts", () => {
    for (const role of AHL_ROLES) expect(DEFAULT_PERMISSIONS[role]?.length ?? 0).toBeGreaterThan(0);
  });
});
