import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { pool } from "@/db";
import {
  emailTaken,
  listAccounts,
  revokeAccountSessions,
  setAccountStatus,
  touchSignIn,
} from "@/lib/identity-store";
import { validateSchoolAccount } from "@/lib/school-user-validation";

/**
 * V5-6.74 — L'identité, sur une vraie base (baseline + toutes les migrations,
 * 0025 comprise).
 *
 * Ce que ces tests prouvent, et pourquoi chacun compte :
 *
 *  1. **Suspendre ferme les portes ouvertes** : les sessions du compte sont
 *     supprimées et `session_version` augmente — un cookie qui traînerait
 *     ailleurs ne vaut plus rien ;
 *  2. **Rien ne se supprime** : le compte reste, son historique aussi ; il peut
 *     être réactivé ;
 *  3. **Le dernier administrateur actif est protégé** — la même leçon que pour
 *     les rôles (6.65) : une école ne doit pas pouvoir se fermer sa propre porte ;
 *  4. **Une adresse ne sert qu'à un compte**, sans tenir compte de la casse ;
 *  5. **Une connexion réussie active un compte invité**, sans qu'on ait à cocher
 *     quoi que ce soit.
 */

const ACTOR = { id: null as unknown as number, role: "admin" };
const MARQUE = "identity-test-";

async function nettoyer() {
  await pool.query("delete from sessions where user_id in (select id from users where email like $1)", [`${MARQUE}%`]);
  await pool.query("delete from users where email like $1", [`${MARQUE}%`]);
}

async function creer(email: string, role: string, status = "active"): Promise<number> {
  const { rows } = await pool.query<{ id: number }>(
    `insert into users (name, email, password_hash, role, status)
     values ($1, $2, 'x', $3, $4) returning id`,
    [`Test ${email}`, email, role, status],
  );
  return rows[0].id;
}

beforeAll(async () => {
  await nettoyer();
  // La migration 0025 doit avoir créé ses colonnes : c'est le contrat du lot.
  const colonnes = await pool.query<{ column_name: string }>(
    `select column_name from information_schema.columns
      where table_schema='public' and table_name='users'
        and column_name in ('status','session_version','last_login_at','suspended_at','suspended_reason')`,
  );
  expect(colonnes.rows.map((row) => row.column_name).sort()).toEqual(
    ["last_login_at", "session_version", "status", "suspended_at", "suspended_reason"],
  );
});

afterAll(async () => {
  await nettoyer();
});

describe("suspendre un compte", () => {
  it("ferme ses sessions et incrémente sa version", async () => {
    const id = await creer(`${MARQUE}suspendu@ecole.ca`, "teacher");
    await pool.query("insert into sessions (token, user_id, expires_at) values ($1, $2, now() + interval '30 days')", [`tok-${id}`, id]);
    expect((await listAccounts("otrojah")).find((row) => row.id === id)?.activeSessions).toBe(1);

    const resultat = await setAccountStatus({ school: "otrojah", userId: id, status: "suspended", reason: "Accès clos par la direction.", actor: ACTOR });
    expect(resultat.ok).toBe(true);
    if (resultat.ok) expect(resultat.closedSessions).toBe(1);

    const sessions = await pool.query("select 1 from sessions where user_id = $1", [id]);
    expect(sessions.rowCount).toBe(0);
    const version = await pool.query<{ session_version: number; status: string; suspended_reason: string }>(
      "select session_version, status, suspended_reason from users where id = $1", [id],
    );
    expect(version.rows[0].session_version).toBe(1);
    expect(version.rows[0].status).toBe("suspended");
    expect(version.rows[0].suspended_reason).toContain("direction");
  });

  it("ne supprime rien : le compte et son état restent consultables", async () => {
    const compte = (await listAccounts("otrojah")).find((row) => row.email === `${MARQUE}suspendu@ecole.ca`);
    expect(compte).toBeDefined();
    expect(compte!.status).toBe("suspended");
    expect(compte!.suspendedAt).not.toBeNull();
  });

  it("se défait : réactiver rouvre la possibilité d'entrer, sans rouvrir de session", async () => {
    const compte = (await listAccounts("otrojah")).find((row) => row.email === `${MARQUE}suspendu@ecole.ca`)!;
    const resultat = await setAccountStatus({ school: "otrojah", userId: compte.id, status: "active", actor: ACTOR });
    expect(resultat.ok).toBe(true);
    const apres = (await listAccounts("otrojah")).find((row) => row.id === compte.id)!;
    expect(apres.status).toBe("active");
    expect(apres.suspendedAt).toBeNull();
    expect(apres.activeSessions).toBe(0);
  });
});

describe("révoquer les sessions", () => {
  it("déconnecte partout sans changer l'état", async () => {
    const id = await creer(`${MARQUE}session@ecole.ca`, "teacher");
    await pool.query("insert into sessions (token, user_id, expires_at) values ($1, $2, now() + interval '30 days')", [`a-${id}`, id]);
    await pool.query("insert into sessions (token, user_id, expires_at) values ($1, $2, now() + interval '30 days')", [`b-${id}`, id]);

    const resultat = await revokeAccountSessions({ school: "otrojah", userId: id, actor: ACTOR });
    expect(resultat.ok).toBe(true);
    if (resultat.ok) expect(resultat.closedSessions).toBe(2);

    const apres = (await listAccounts("otrojah")).find((row) => row.id === id)!;
    expect(apres.status).toBe("active");
    expect(apres.activeSessions).toBe(0);
  });
});

describe("le dernier administrateur", () => {
  it("ne peut pas être suspendu", async () => {
    const seul = await creer(`${MARQUE}admin@ecole.ca`, "admin");
    // La base de recette est partagée entre fichiers : on met de côté les autres
    // administrateurs actifs, puis on les rend exactement comme trouvés.
    const autres = await pool.query<{ id: number }>(
      "select id from users where role='admin' and status='active' and id <> $1", [seul],
    );
    const mis_De_Cote = autres.rows.map((row) => row.id);
    if (mis_De_Cote.length) {
      await pool.query("update users set status='suspended' where id = any($1::int[])", [mis_De_Cote]);
    }
    try {
      const refus = await setAccountStatus({ school: "otrojah", userId: seul, status: "suspended", actor: ACTOR });
      expect(refus.ok).toBe(false);
      if (!refus.ok) {
        expect(refus.status).toBe(409);
        expect(refus.error).toContain("administrateur");
      }
    } finally {
      if (mis_De_Cote.length) {
        await pool.query("update users set status='active' where id = any($1::int[])", [mis_De_Cote]);
      }
    }
  });
});

describe("l'adresse comme identifiant", () => {
  it("n'accepte pas deux comptes pour la même adresse, quelle que soit la casse", async () => {
    const id = await creer(`${MARQUE}casse@ecole.ca`, "teacher");
    expect(await emailTaken("otrojah", `${MARQUE}Casse@Ecole.CA`)).toBe(true);
    expect(await emailTaken("otrojah", `${MARQUE}casse@ecole.ca`, id)).toBe(false);
    expect(await emailTaken("otrojah", `${MARQUE}autre@ecole.ca`)).toBe(false);
  });

  it("est vérifiée avant l'envoi, avec une phrase lisible", async () => {
    // Le formulaire normalise l'adresse avant de la proposer : c'est la même clé
    // que celle qui sera comparée en base.
    const compte = validateSchoolAccount("Marie", " Marie@Ecole.CA ");
    expect(compte?.email).toBe("marie@ecole.ca");
    expect(await emailTaken("otrojah", compte!.email)).toBe(false);
  });

  it("la base refuse elle-même un doublon exact", async () => {
    await creer(`${MARQUE}unique@ecole.ca`, "teacher");
    await expect(creer(`${MARQUE}unique@ecole.ca`, "teacher")).rejects.toThrow();
  });
});

describe("la trace d'entrée", () => {
  it("active un compte invité à sa première connexion", async () => {
    const id = await creer(`${MARQUE}invite@ecole.ca`, "parent", "invited");
    expect((await listAccounts("otrojah")).find((row) => row.id === id)?.status).toBe("invited");
    await touchSignIn("otrojah", id);
    const apres = (await listAccounts("otrojah")).find((row) => row.id === id)!;
    expect(apres.status).toBe("active");
    expect(apres.lastLoginAt).not.toBeNull();
  });
});
