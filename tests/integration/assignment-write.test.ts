import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Client } from "pg";
import { creerBaseScratch, pointerApplication, restaurerApplication, type BaseScratch } from "./scratch-db";

/**
 * V5-7.05 (M1, 0034) — Les affectations, écriture comprise, sur une vraie base.
 *
 * `role-assignments.test.ts` vérifie ce que **la base** garantit seule (unicité,
 * portées fermées, révocation datée, modèles semés). Ce fichier vérifie ce que
 * **la couche d'écriture** ajoute, et qui ne s'écrit pas dans un CHECK :
 *
 *  1. **un modèle ne s'attribue pas** — il se clone ;
 *  2. **on n'attribue pas un rôle plus large que soi** (anti-escalade, le même
 *     garde-fou que l'édition des rôles, un cran plus loin) ;
 *  3. **on n'efface pas, on révoque** — la ligne reste, datée, et on peut la relire ;
 *  4. **sans pont d'identité, on n'écrit pas** et on dit pourquoi : sur la base du
 *     client, `platform_users` est vide, et une affectation écrite sous une
 *     identité inventée ne désignerait personne.
 *
 * Le motif est celui de `teacher-directory.test.ts` : la base jetable est créée
 * **avant** l'import des modules testés. `src/db` lit `DATABASE_URL` à l'import et
 * met le pool en cache ; importer d'abord, pointer ensuite, reviendrait à tester
 * la base partagée au lieu de celle qu'on vient de construire.
 */

const URL_INITIALE = process.env.DATABASE_URL;
const DIRECTEUR = { userId: null, role: "admin" } as const;
const MODELE = "modele-enseignant";

let base: BaseScratch;
let pg: Client;
let assignments: typeof import("@/lib/assignments");
let roles: typeof import("@/lib/roles");

/**
 * Le pont d'identité de la plateforme (`platform_users`, `migration_identity_map`)
 * **n'est pas créé par les migrations** : il vient de l'installateur du portail.
 * Une base construite à partir du socle ne l'a donc pas — ce n'est pas un défaut
 * du code testé. Les tests qui ont besoin d'un compte canonique le posent ici.
 */
async function poserPontIdentite() {
  await pg.query(`
    create table if not exists platform_users (
      id uuid primary key, email text not null, name text not null,
      password_hash text, status text not null default 'active',
      created_at timestamptz not null default now()
    );
    create table if not exists migration_identity_map (
      id serial primary key, platform_user_id uuid,
      source_system text not null, source_user_id bigint not null
    );
  `);
}

async function retirerPontIdentite() {
  await pg.query("drop table if exists migration_identity_map; drop table if exists platform_users;");
}

async function lien(identite: string, sourceUserId: number) {
  await pg.query(
    "insert into platform_users (id, email, name, status) values ($1, $2, $3, 'active') on conflict (id) do nothing",
    [identite, `compte-${sourceUserId}@ecole.test`, `Compte ${sourceUserId}`],
  );
  await pg.query(
    "insert into migration_identity_map (platform_user_id, source_system, source_user_id) values ($1, 'users', $2) on conflict do nothing",
    [identite, sourceUserId],
  );
}

/** Un rôle d'école qui détient exactement ces droits. */
async function semerRole(roleKey: string, permissions: string[]) {
  await pg.query(
    "insert into roles (school, role_key, display_name, configured) values ('otrojah', $1, $1, true) on conflict do nothing",
    [roleKey],
  );
  for (const permission of permissions) {
    await pg.query(
      "insert into role_permissions (school, role_key, permission) values ('otrojah', $1, $2) on conflict do nothing",
      [roleKey, permission],
    );
  }
}

async function compter(sql: string): Promise<number> {
  const { rows } = await pg.query<{ n: number }>(sql);
  return rows[0]?.n ?? 0;
}

beforeAll(async () => {
  base = await creerBaseScratch("assignment-write");
  pointerApplication(base.url);
  assignments = await import("@/lib/assignments");
  roles = await import("@/lib/roles");
  // Depuis V5-7.05, les deux modules partagent leurs caches (`rolesAvailable`,
  // `assignmentsAvailable`). Les tests de ce fichier changent de base a chaque
  // `withBaseScratch` : on remet les deux a zero a chaque test.

  pg = new Client({ connectionString: base.url });
  await pg.connect();
  const { rows } = await pg.query("select count(*)::int as n from programs");
  expect(rows[0].n, "0032 doit avoir semé les deux programmes").toBe(2);
});

afterAll(async () => {
  await pg.end().catch(() => undefined);
  await restaurerApplication(URL_INITIALE);
  await base.detruire();
});

beforeEach(async () => {
  await pg.query("delete from role_assignment_scopes; delete from role_assignments;");
  await pg.query("delete from role_permissions where role_key not in ('admin','teacher','parent','student');");
  await pg.query("delete from roles where role_key not in ('admin','teacher','parent','student');");
  await pg.query("delete from users where email like 'compte-%@ecole.test' or email like 'assistante@ecole.test'");
  await retirerPontIdentite();
  roles.resetRolesCache();
  assignments.resetAssignmentsCache();
});

describe("V5-7.05 — écrire une affectation", () => {
  it("refuse un modèle : il se clone, il ne s'attribue pas", async () => {
    await poserPontIdentite();
    await lien("aaaaaaaa-1111-4111-8111-111111111111", 9801);

    const resultat = await assignments.assignRole("otrojah", {
      platformUserId: "aaaaaaaa-1111-4111-8111-111111111111",
      programKey: "otrojah",
      roleKey: MODELE,
    }, DIRECTEUR);

    expect(resultat.ok).toBe(false);
    if (resultat.ok) return;
    expect(resultat.status).toBe(400);
    expect(resultat.error).toMatch(/modèle/i);
    expect(await compter("select count(*)::int as n from role_assignments")).toBe(0);
  });

  it("refuse d'attribuer un rôle qui détient plus que l'acteur", async () => {
    await poserPontIdentite();
    await lien("cccccccc-3333-4333-8333-333333333333", 9802);
    await semerRole("assistant", ["students.view"]);
    await semerRole("tresorier", ["students.view", "finance.payment"]);

    const resultat = await assignments.assignRole("otrojah", {
      platformUserId: "cccccccc-3333-4333-8333-333333333333",
      programKey: "otrojah",
      roleKey: "tresorier",
    }, { userId: null, role: "assistant" });

    expect(resultat.ok).toBe(false);
    if (resultat.ok) return;
    expect(resultat.status).toBe(403);
    expect(resultat.error).toContain("finance.payment");
    expect(await compter("select count(*)::int as n from role_assignments")).toBe(0);
  });

  it("écrit, relit avec sa portée, puis révoque sans effacer", async () => {
    await poserPontIdentite();
    await lien("dddddddd-4444-4444-8444-444444444444", 9803);
    await semerRole("assistant", ["students.view"]);
    await pg.query(
      "insert into users (id, name, email, password_hash, role) values (9803, 'Assistante Test', 'assistante@ecole.test', 'x', 'assistant') on conflict (id) do nothing",
    );

    const attribution = await assignments.assignRole("otrojah", {
      platformUserId: "dddddddd-4444-4444-8444-444444444444",
      programKey: "otrojah",
      roleKey: "assistant",
      scopes: [{ type: "halaqa", ref: "12" }],
    }, DIRECTEUR);
    expect(attribution.ok, attribution.ok ? "" : attribution.error).toBe(true);
    if (!attribution.ok) return;

    // Deux fois la même : refusée, et dite.
    const doublon = await assignments.assignRole("otrojah", {
      platformUserId: "dddddddd-4444-4444-8444-444444444444",
      programKey: "otrojah",
      roleKey: "assistant",
    }, DIRECTEUR);
    expect(doublon.ok).toBe(false);
    if (!doublon.ok) expect(doublon.status).toBe(409);

    // L'écran relit la ligne, avec sa portée.
    const tableau = await assignments.assignmentBoard("otrojah");
    expect(tableau.available).toBe(true);
    expect(tableau.canonical).toBe(true);
    const compte = tableau.accounts.find((ligne) => ligne.sourceUserId === 9803);
    expect(compte?.platformUserId).toBe("dddddddd-4444-4444-8444-444444444444");
    expect(compte?.assignments).toHaveLength(1);
    expect(compte?.assignments[0].roleKey).toBe("assistant");
    expect(compte?.assignments[0].scopes).toEqual([{ type: "halaqa", ref: "12" }]);

    // Révocation : la ligne reste, datée.
    const revocation = await assignments.revokeAssignment("otrojah", attribution.assignment.id, DIRECTEUR, "fin de mission");
    expect(revocation.ok, revocation.ok ? "" : revocation.error).toBe(true);
    const apres = await assignments.assignmentBoard("otrojah");
    const ligne = apres.accounts.find((item) => item.sourceUserId === 9803)?.assignments[0];
    expect(ligne?.status).toBe("revoked");
    expect(ligne?.revokedAt).toBeTruthy();
    expect(await compter("select count(*)::int as n from role_assignments")).toBe(1);
  });

  it("laisse un même compte travailler dans les deux programmes", async () => {
    await poserPontIdentite();
    await lien("eeeeeeee-5555-4555-8555-555555555555", 9804);
    await semerRole("assistant", ["students.view"]);
    await pg.query(
      "insert into users (id, name, email, password_hash, role) values (9804, 'Double Programme', 'double@ecole.test', 'x', 'assistant') on conflict (id) do nothing",
    );

    const matin = await assignments.assignRole("otrojah", {
      platformUserId: "eeeeeeee-5555-4555-8555-555555555555", programKey: "otrojah", roleKey: "assistant",
    }, DIRECTEUR);
    expect(matin.ok).toBe(true);
    await pg.query("insert into roles (school, role_key, configured) values ('ahl-alquran', 'assistant', true) on conflict do nothing");
    await pg.query("insert into role_permissions (school, role_key, permission) values ('ahl-alquran', 'assistant', 'students.view') on conflict do nothing");
    const apresMidi = await assignments.assignRole("ahl-alquran", {
      platformUserId: "eeeeeeee-5555-4555-8555-555555555555", programKey: "ahl-alquran", roleKey: "assistant",
    }, DIRECTEUR);
    expect(apresMidi.ok, apresMidi.ok ? "" : apresMidi.error).toBe(true);

    // Deux lignes, deux programmes : la seconde n'écrase pas la première.
    expect(await compter("select count(*)::int as n from role_assignments")).toBe(2);
    const programmes = await pg.query<{ key: string }>(
      `select distinct p.key from role_assignments a join programs p on p.id = a.program_id
        where a.platform_user_id = 'eeeeeeee-5555-4555-8555-555555555555' order by p.key`,
    );
    expect(programmes.rows.map((ligne) => ligne.key)).toEqual(["ahl-alquran", "otrojah"]);
  });

  it("n'écrit pas sans pont d'identité, et nomme le chemin", async () => {
    // Aucun `platform_users`, aucune correspondance : l'état réel du client.
    const tableau = await assignments.assignmentBoard("otrojah");
    expect(tableau.available).toBe(true);
    expect(tableau.canonical).toBe(false);
    expect(tableau.blocker).toMatch(/arbitrage|canonique/i);
    expect(tableau.accounts.length, "les comptes hérités restent visibles").toBeGreaterThan(0);

    const resultat = await assignments.assignRole("otrojah", {
      platformUserId: "ffffffff-6666-4666-8666-666666666666",
      programKey: "otrojah",
      roleKey: "teacher",
    }, DIRECTEUR);
    expect(resultat.ok).toBe(false);
    if (!resultat.ok) expect(resultat.status).toBe(409);
    expect(await compter("select count(*)::int as n from role_assignments")).toBe(0);
  });
});
