import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { withBaseScratch } from "./scratch-db";

/**
 * V5-7.04 (M1, 0034) — Rôles multiples, portées, modèles.
 *
 * La décision de la direction, rappelée dans la migration :
 *
 *   > Un rôle est attribué par programme, et la même personne peut travailler
 *   > dans les deux programmes.
 *
 * Ce fichier vérifie ce que la base doit garantir toute seule :
 *
 *  1. **plusieurs affectations pour un même compte**, y compris dans deux
 *     programmes — c'est précisément ce que `school_memberships` interdit
 *     encore, et pourquoi les affectations vivent à côté ;
 *  2. **un modèle n'est pas un rôle** : il se clone, il ne s'attribue pas ;
 *  3. **une portée restreint, elle n'élargit pas** : une affectation sans portée
 *     vaut pour tout le programme ; une portée nommme une halaqa, un groupe,
 *     des élèves ou une famille ;
 *  4. **le retour arrière refuse d'effacer « qui travaille où »**.
 */

const UP = resolve(process.cwd(), "drizzle", "0034_v5_role_assignments.sql");
const DOWN = resolve(process.cwd(), "drizzle", "0034_v5_role_assignments.down.sql");
const COMPTE = "aaaaaaaa-1111-4111-8111-111111111111";

const MODELES = [
  "modele-directeur", "modele-adjoint", "modele-comptable", "modele-secretaire",
  "modele-surveillant", "modele-enseignant", "modele-enseignant-tajwid",
  "modele-assistant", "modele-parent", "modele-apprenant-adulte", "modele-apprenant-enfant",
];

/**
 * Fait pointer les lectures de l'application sur la base jetable.
 *
 * `src/db` lit `DATABASE_URL` a l'import, cree son pool, et l'EXPORTE : changer
 * la variable ensuite ne change pas le pool deja exporte. Il faut donc un
 * registre de modules neuf (`vi.resetModules()`) avant chaque import, sinon le
 * second test interroge la base du premier — detruite entre-temps — et recoit un
 * tableau vide que son `catch` transforme en « aucune affectation ».
 *
 * Le pool precedent est ferme avant d'en ouvrir un autre.
 */
async function pointerSur(url: string, corps: () => Promise<void>) {
  const globalForDb = globalThis as typeof globalThis & { __arenaNextJsPostgresqlPool?: { end?: () => Promise<void> } };
  const avant = process.env.DATABASE_URL;
  const precedent = globalForDb.__arenaNextJsPostgresqlPool;
  delete globalForDb.__arenaNextJsPostgresqlPool;
  if (precedent?.end) await precedent.end().catch(() => undefined);
  process.env.DATABASE_URL = url;
  vi.resetModules();
  try {
    await corps();
  } finally {
    // `delete` sur une propriete declaree optionnelle fait inferer `never` a
    // toute lecture suivante de cette propriete -- et `.end()` n'existe pas sur
    // `never`. On lit donc le pool par un alias, qui garde son type.
    const registre = globalForDb as unknown as Record<string, { end?: () => Promise<void> } | undefined>;
    const courant = registre.__arenaNextJsPostgresqlPool;
    delete globalForDb.__arenaNextJsPostgresqlPool;
    if (courant?.end) await courant.end().catch(() => undefined);
    process.env.DATABASE_URL = avant;
    vi.resetModules();
  }
}

describe("0034, les affectations", () => {
  it("donne plusieurs programmes à un même compte", async () => {
    await withBaseScratch("roles-0034", async (base) => {
      const { rows: prog } = await base.query<{ id: number; key: string }>("select id, key from programs");
      const otrojah = prog.find((row) => row.key === "otrojah")!;
      const ahl = prog.find((row) => row.key === "ahl-alquran")!;

      // Enseignante à Otrojah le matin, surveillante à Ahl l'après-midi.
      const { rows } = await base.query<{ n: number }>(
        `with insere as (
           insert into role_assignments (platform_user_id, program_id, role_key) values
             ($1, $2, 'teacher'),
             ($1, $3, 'superviseur')
           returning id
         ) select count(*)::int as n from insere`,
        [COMPTE, otrojah.id, ahl.id],
      );
      expect(rows[0].n).toBe(2);

      const { rows: lues } = await base.query<{ program_key: string; role_key: string }>(
        `select p.key as program_key, a.role_key
           from role_assignments a join programs p on p.id = a.program_id
          where a.platform_user_id = $1 order by p.key`,
        [COMPTE],
      );
      expect(lues).toEqual([
        { program_key: "ahl-alquran", role_key: "superviseur" },
        { program_key: "otrojah", role_key: "teacher" },
      ]);
    });
  });

  it("refuse deux fois le même rôle dans le même programme, pas deux rôles", async () => {
    await withBaseScratch("roles-0034-unique", async (base) => {
      const { rows } = await base.query<{ id: number }>("select id from programs where key = 'otrojah'");
      const autre = "bbbbbbbb-2222-4222-8222-222222222222";
      await base.query("insert into role_assignments (platform_user_id, program_id, role_key) values ($1, $2, 'teacher')", [
        autre, rows[0].id,
      ]);
      await expect(
        base.query("insert into role_assignments (platform_user_id, program_id, role_key) values ($1, $2, 'teacher')", [
          autre, rows[0].id,
        ]),
      ).rejects.toThrow(/role_assignments_platform_user_id_program_id_role_key_key/);

      // Deux rôles différents dans le même programme : accepté.
      await base.query("insert into role_assignments (platform_user_id, program_id, role_key) values ($1, $2, 'surveillant')", [
        autre, rows[0].id,
      ]);
      const compte = await base.query<{ n: number }>(
        "select count(*)::int as n from role_assignments where platform_user_id = $1",
        [autre],
      );
      expect(compte.rows[0].n).toBe(2);
    });
  });

  it("restreint par une portée, et se révoque avec une date", async () => {
    await withBaseScratch("roles-0034-portee", async (base) => {
      const { rows } = await base.query<{ id: number }>("select id from programs where key = 'otrojah'");
      const { rows: aff } = await base.query<{ id: number }>(
        "insert into role_assignments (platform_user_id, program_id, role_key) values ($1, $2, 'teacher') returning id",
        [COMPTE, rows[0].id],
      );
      await base.query(
        "insert into role_assignment_scopes (assignment_id, scope_type, scope_ref) values ($1, 'halaqa', '42'), ($1, 'students', '7')",
        [aff[0].id],
      );
      const portees = await base.query<{ n: number }>(
        "select count(*)::int as n from role_assignment_scopes where assignment_id = $1",
        [aff[0].id],
      );
      expect(portees.rows[0].n).toBe(2);

      // Une portée de type inconnu est refusée : la liste est fermée.
      await expect(
        base.query("insert into role_assignment_scopes (assignment_id, scope_type, scope_ref) values ($1, 'ecole', 'x')", [
          aff[0].id,
        ]),
      ).rejects.toThrow(/role_assignment_scopes_scope_type_check/);

      // Révoquer sans date est refusé : l'historique d'une délégation se date.
      await expect(
        base.query("update role_assignments set status = 'revoked' where id = $1", [aff[0].id]),
      ).rejects.toThrow(/role_assignments_revoked_check/);
      await base.query("update role_assignments set status = 'revoked', revoked_at = now() where id = $1", [aff[0].id]);
    });
  });
});

describe("0034, les lectures de l'application", () => {
  /**
   * V5-7.04 a livré `listTemplates` et `assignmentsOf` **sans test de lecture** :
   * seule la base était vérifiée. `listTemplates` parcourait le `QueryResult` au
   * lieu de `.rows` ; TypeScript le refusait, mais le `catch` de la fonction
   * (prévu pour « 0034 non appliquée ») avalait l'erreur et rendait **zéro
   * modèle** en silence. L'écran aurait affiché « aucun modèle » sur une base
   * parfaitement à jour.
   *
   * Ces deux tests tiennent la lecture : onze modèles pour Otrojah, dix pour
   * Ahl Al-Quran, chacun avec ses droits, et zéro affectation pour un compte
   * qui n'en a pas.
   */
  it("listTemplates rend onze modèles, avec leurs droits", async () => {
    await withBaseScratch("lecture-modeles", async (base) => {
      await pointerSur(base.url, async () => {
        const { listTemplates, listRoles, resetRolesCache } = await import("@/lib/roles");
        resetRolesCache();
        const otrojah = await listTemplates("otrojah");
        const ahl = await listTemplates("ahl-alquran");
        expect(otrojah).toHaveLength(11);
        expect(ahl).toHaveLength(10);
        const directeur = otrojah.find((modele) => modele.roleKey === "modele-directeur");
        expect(directeur, "le modele directeur doit exister").toBeTruthy();
        expect(directeur!.permissions.length).toBeGreaterThan(50);
        expect(directeur!.displayName).toMatch(/Directeur/);
        // Aucun modele ne doit apparaitre comme role attribuable.
        const roles = await listRoles("otrojah");
        expect(roles.some((role) => role.roleKey.startsWith("modele-"))).toBe(false);
      });
    });
  });

  it("assignmentsOf rend un tableau vide, jamais une erreur, pour un compte sans affectation", async () => {
    await withBaseScratch("lecture-affectations", async (base) => {
      await pointerSur(base.url, async () => {
        const { assignmentsOf } = await import("@/lib/roles");
        const vide = await assignmentsOf("00000000-0000-4000-8000-000000000000");
        expect(vide).toEqual([]);
        const { rows } = await base.query<{ id: number }>("select id from programs where key = 'otrojah'");
        await base.query(
          "insert into role_assignments (platform_user_id, program_id, role_key) values ($1, $2, 'teacher')",
          ["11111111-1111-4111-8111-111111111111", rows[0].id],
        );
        const lue = await assignmentsOf("11111111-1111-4111-8111-111111111111");
        expect(lue).toHaveLength(1);
        expect(lue[0].programKey).toBe("otrojah");
        expect(lue[0].roleKey).toBe("teacher");
      });
    });
  });
});

describe("0034, les modèles", () => {
  it("sème onze modèles pour Otrojah, dix pour Ahl Al-Quran (pas de parent)", async () => {
    await withBaseScratch("modeles-0034", async (base) => {
      const { rows } = await base.query<{ school: string; role_key: string }>(
        "select school, role_key from roles where is_template order by school, role_key",
      );
      const otrojah = rows.filter((row) => row.school === "otrojah").map((row) => row.role_key);
      const ahl = rows.filter((row) => row.school === "ahl-alquran").map((row) => row.role_key);
      expect(otrojah.sort()).toEqual([...MODELES].sort());
      expect(ahl.sort()).toEqual(MODELES.filter((cle) => cle !== "modele-parent").sort());
    });
  });

  it("les modèles portent leurs droits, et le directeur les porte tous", async () => {
    await withBaseScratch("modeles-droits", async (base) => {
      const { rows } = await base.query<{ role_key: string; n: number }>(
        `select role_key, count(*)::int as n from role_permissions
          where school = 'otrojah' and role_key like 'modele-%' group by 1 order by 1`,
      );
      const parCle = new Map(rows.map((row) => [row.role_key, row.n]));
      expect(parCle.get("modele-directeur")).toBe(57);
      expect(parCle.get("modele-enseignant")).toBe(18);
      expect(parCle.get("modele-parent")).toBe(5);
      expect(parCle.get("modele-apprenant-enfant")).toBe(4);
      // La secrétaire encaisse : le droit du guichet est dans son modèle.
      const secretaire = await base.query<{ permission: string }>(
        "select permission from role_permissions where school = 'otrojah' and role_key = 'modele-secretaire' order by 1",
      );
      const droits = secretaire.rows.map((row) => row.permission);
      expect(droits).toContain("finance.payment");
      expect(droits).not.toContain("finance.edit");
    });
  });
});

describe("0034, le retour arrière", () => {
  it("refuse de s'exécuter quand des affectations existent", async () => {
    await withBaseScratch("retour-0034", async (base) => {
      const { rows } = await base.query<{ id: number }>("select id from programs where key = 'otrojah'");
      await base.query("insert into role_assignments (platform_user_id, program_id, role_key) values ($1, $2, 'teacher')", [
        COMPTE, rows[0].id,
      ]);
      await expect(base.query(readFileSync(DOWN, "utf8"))).rejects.toThrow(/Retour arriere refuse/);
    });
  });

  it("s'exécute sans affectation, et remet les modèles de côté", async () => {
    await withBaseScratch("retour-ok-0034", async (base) => {
      const avant = await base.query<{ n: number }>("select count(*)::int as n from roles where is_template");
      expect(avant.rows[0].n).toBe(21);

      await base.query(readFileSync(DOWN, "utf8"));

      const apres = await base.query<{ n: number }>("select count(*)::int as n from roles where is_template");
      expect(apres.rows[0].n).toBe(0);
      const tables = await base.query<{ a: string | null; b: string | null }>(
        "select to_regclass('public.role_assignments')::text as a, to_regclass('public.role_assignment_scopes')::text as b",
      );
      expect(tables.rows[0]).toEqual({ a: null, b: null });

      // Rejouer la montée redonne exactement les mêmes modèles.
      await base.query(readFileSync(UP, "utf8"));
      const remis = await base.query<{ n: number }>("select count(*)::int as n from roles where is_template");
      expect(remis.rows[0].n).toBe(21);
    });
  });
});
