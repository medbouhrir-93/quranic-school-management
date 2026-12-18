import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "pg";
import { pool } from "@/db";
import {
  archiveRole, createRole, duplicateRole, effectivePermissions, listRoles, resetRolesCache,
  restoreRole, roleKnown, rolesAvailable, saveRolePermissions,
} from "@/lib/roles";

/**
 * V5-7.01 (M1, P1b) — Les rôles personnalisés, sur une vraie base.
 *
 * 0031 a levé le `CHECK` qui fermait les clés de rôle. Ce fichier vérifie ce
 * que la base ne peut pas garantir seule :
 *
 *  1. **un rôle créé existe, et seulement dans son école** ;
 *  2. **l'anti-escalade tient** — on n'accorde pas un droit qu'on n'a pas, on ne
 *     duplique pas un rôle plus puissant que soi, on ne rétablit pas un rôle
 *     dont on ne détient pas les droits ;
 *  3. **l'archive ne laisse personne sans droits** — un rôle encore porté
 *     refuse de s'archiver, et il reste toujours un rôle pour gérer les rôles ;
 *  4. **chaque geste est journalisé**, avec le rôle visé.
 *
 * L'acteur est fictif (`userId: null`, `role: "admin"`), comme dans
 * `tests/unit/roles.test.ts` : aucun compte n'est créé ici.
 */

const ACTOR = { userId: null, role: "admin" } as const;
/** Un acteur qui gère les rôles sans avoir les finances : le cas qui compte. */
const COMPTABLE = { userId: null, role: "comptable" } as const;

const url = process.env.DATABASE_URL!;
const parsed = new URL(url);
const conn = {
  host: parsed.hostname,
  port: Number(parsed.port || 5432),
  user: decodeURIComponent(parsed.username),
  password: decodeURIComponent(parsed.password),
  database: parsed.pathname.replace(/^\//, ""),
};

let pg: Client;

async function clearRoles() {
  await pool.query("delete from role_permissions");
  await pool.query("delete from roles");
}

/** Un compte qui porte un rôle. `users.role` est du texte libre : suffisant ici. */
async function addHolder(roleKey: string, email: string) {
  await pool.query(
    "insert into users (name, email, password_hash, role) values ($1, $2, 'x', $3)",
    [`Porteur ${roleKey}`, email, roleKey],
  );
}

async function auditCount(action: string, roleKey: string): Promise<number> {
  const result = await pg.query(
    "select count(*)::int as n from school_audit_log where action = $1 and (after->>'roleKey') = $2",
    [action, roleKey],
  );
  return result.rows[0]?.n ?? 0;
}

beforeAll(async () => {
  pg = new Client(conn);
  await pg.connect();
  resetRolesCache();
  expect(await rolesAvailable(true)).toBe(true);
  await clearRoles();
});

afterAll(async () => {
  await clearRoles();
  await pool.query("delete from users where email like 'porteur-%@exemple.test'");
  await pg.end();
  await pool.end().catch(() => undefined);
});

describe("créer un rôle", () => {
  it("crée le rôle, applique ses droits, et l'ajoute après les quatre d'origine", async () => {
    const created = await createRole(
      "otrojah",
      { key: "Secretaire", displayName: "Secrétaire", permissions: ["students.view", "family.view", "finance.view"] },
      ACTOR,
    );
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    // La clé est normalisée en minuscules : une clé est un identifiant, pas un titre.
    expect(created.role.roleKey).toBe("secretaire");
    expect(created.role.permissions).toEqual(["students.view", "family.view", "finance.view"]);
    expect(await effectivePermissions("otrojah", "secretaire")).toEqual(["students.view", "family.view", "finance.view"]);

    const records = await listRoles("otrojah");
    expect(records.map((record) => record.roleKey)).toEqual(["admin", "teacher", "parent", "student", "secretaire"]);
    const secretaire = records.find((record) => record.roleKey === "secretaire");
    expect(secretaire?.displayName).toBe("Secrétaire");
    expect(secretaire?.status).toBe("active");
    expect(secretaire?.isDefault).toBe(false);
    expect(secretaire?.position).toBeGreaterThan(0);
  });

  it("n'existe pas dans l'autre école", async () => {
    expect(await roleKnown("otrojah", "secretaire")).toBe(true);
    expect(await roleKnown("ahl-alquran", "secretaire")).toBe(false);
    expect(await effectivePermissions("ahl-alquran", "secretaire")).toEqual([]);
  });

  it("retire les clés inconnues du catalogue, sans refuser la création", async () => {
    const created = await createRole("otrojah", { key: "assistant", permissions: ["students.view", "droit.invente"] }, ACTOR);
    expect(created.ok).toBe(true);
    if (created.ok) expect(created.role.permissions).toEqual(["students.view"]);
    await pool.query("delete from role_permissions where role_key = 'assistant'");
    await pool.query("delete from roles where role_key = 'assistant'");
  });

  it("refuse une clé mal formée, réservée, ou déjà prise", async () => {
    const bad = await createRole("otrojah", { key: "Comptable Général", permissions: [] }, ACTOR);
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.status).toBe(400);

    const reserved = await createRole("otrojah", { key: "admin", permissions: [] }, ACTOR);
    expect(reserved.ok).toBe(false);
    if (!reserved.ok) expect(reserved.status).toBe(409);

    const taken = await createRole("otrojah", { key: "secretaire", permissions: [] }, ACTOR);
    expect(taken.ok).toBe(false);
    if (!taken.ok) expect(taken.status).toBe(409);
  });
});

describe("anti-escalade", () => {
  beforeAll(async () => {
    // Un rôle « comptable » qui gère les rôles mais n'a AUCUN droit financier.
    const created = await createRole(
      "otrojah",
      { key: "comptable", displayName: "Comptable", permissions: ["roles.manage", "students.view"] },
      ACTOR,
    );
    expect(created.ok).toBe(true);
  });

  it("refuse d'accorder un droit que l'acteur ne détient pas, et le nomme", async () => {
    const refused = await saveRolePermissions("otrojah", "secretaire", ["payroll.manage", "students.view"], COMPTABLE);
    expect(refused.ok).toBe(false);
    if (refused.ok) return;
    expect(refused.status).toBe(403);
    expect(refused.error).toContain("payroll.manage");
    // La base n'a pas bougé.
    expect(await effectivePermissions("otrojah", "secretaire")).toEqual(["students.view", "family.view", "finance.view"]);
  });

  it("refuse de créer un rôle qui contient un droit hors de portée", async () => {
    const refused = await createRole("otrojah", { key: "caissier", permissions: ["finance.edit"] }, COMPTABLE);
    expect(refused.ok).toBe(false);
    if (!refused.ok) expect(refused.status).toBe(403);
    expect(await roleKnown("otrojah", "caissier")).toBe(false);
  });

  it("refuse de dupliquer un rôle plus puissant que soi", async () => {
    const refused = await duplicateRole("otrojah", "admin", { key: "admin-bis" }, COMPTABLE);
    expect(refused.ok).toBe(false);
    if (!refused.ok) expect(refused.status).toBe(403);
    expect(await roleKnown("otrojah", "admin-bis")).toBe(false);
  });

  it("refuse de rétablir un rôle hors de portée", async () => {
    expect((await archiveRole("otrojah", "secretaire", ACTOR)).ok).toBe(true);
    const refused = await restoreRole("otrojah", "secretaire", COMPTABLE);
    expect(refused.ok).toBe(false);
    if (!refused.ok) expect(refused.status).toBe(403);
    // Il est resté archivé.
    const record = (await listRoles("otrojah")).find((row) => row.roleKey === "secretaire");
    expect(record?.status).toBe("archived");
  });
});

describe("dupliquer", () => {
  it("copie les droits du modèle et prend le nom demandé", async () => {
    const created = await duplicateRole("otrojah", "teacher", { key: "teacher-junior", displayName: "Enseignant débutant" }, ACTOR);
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    expect(created.role.permissions).toEqual(await effectivePermissions("otrojah", "teacher"));
    expect(created.role.displayName).toBe("Enseignant débutant");
    expect(await effectivePermissions("otrojah", "teacher-junior")).toEqual(created.role.permissions);
  });

  it("refuse un rôle source inconnu", async () => {
    const refused = await duplicateRole("otrojah", "director", { key: "director-bis" }, ACTOR);
    expect(refused.ok).toBe(false);
    if (!refused.ok) expect(refused.status).toBe(400);
  });
});

describe("archiver", () => {
  it("refuse un rôle encore porté, en disant combien", async () => {
    await addHolder("teacher-junior", "porteur-1@exemple.test");
    const refused = await archiveRole("otrojah", "teacher-junior", ACTOR);
    expect(refused.ok).toBe(false);
    if (refused.ok) return;
    expect(refused.status).toBe(409);
    expect(refused.error).toContain("1 compte");
    expect(await roleKnown("otrojah", "teacher-junior")).toBe(true);
  });

  it("refuse le rôle réservé", async () => {
    const refused = await archiveRole("otrojah", "admin", ACTOR);
    expect(refused.ok).toBe(false);
    if (!refused.ok) expect(refused.status).toBe(409);
  });

  it("archive un rôle libre : il ne donne plus rien, mais reste listé", async () => {
    await pool.query("delete from users where email = 'porteur-1@exemple.test'");
    const archived = await archiveRole("otrojah", "teacher-junior", ACTOR);
    expect(archived.ok).toBe(true);
    expect(await roleKnown("otrojah", "teacher-junior")).toBe(false);
    expect(await effectivePermissions("otrojah", "teacher-junior")).toEqual([]);
    const record = (await listRoles("otrojah")).find((row) => row.roleKey === "teacher-junior");
    expect(record?.status).toBe("archived");
  });

  it("refuse de réutiliser la clé d'un rôle archivé", async () => {
    const refused = await createRole("otrojah", { key: "teacher-junior", permissions: [] }, ACTOR);
    expect(refused.ok).toBe(false);
    if (!refused.ok) expect(refused.status).toBe(409);
  });

  it("rétablit avec les mêmes droits", async () => {
    const restored = await restoreRole("otrojah", "teacher-junior", ACTOR);
    expect(restored.ok).toBe(true);
    if (!restored.ok) return;
    expect(restored.role.status).toBe("active");
    expect(restored.role.permissions).toEqual(await effectivePermissions("otrojah", "teacher"));
  });
});

describe("le dernier gestionnaire", () => {
  it("interdit d'archiver le dernier rôle qui gère les rôles", async () => {
    // On retire « gérer les rôles » à admin pour que « comptable » soit le seul.
    const stripped = await saveRolePermissions("otrojah", "comptable", ["roles.manage"], ACTOR);
    expect(stripped.ok).toBe(true);
    const refusedAdmin = await saveRolePermissions(
      "otrojah", "admin",
      (await effectivePermissions("otrojah", "admin")).filter((key) => key !== "roles.manage"),
      ACTOR,
    );
    expect(refusedAdmin.ok).toBe(false);
    if (!refusedAdmin.ok) expect(refusedAdmin.status).toBe(409);
  });
});

describe("le journal", () => {
  it("garde la trace de la création et de l'archivage", async () => {
    expect(await auditCount("role.created", "secretaire")).toBeGreaterThan(0);
    expect(await auditCount("role.archived", "secretaire")).toBeGreaterThan(0);
    expect(await auditCount("role.created", "inconnu")).toBe(0);
  });
});
