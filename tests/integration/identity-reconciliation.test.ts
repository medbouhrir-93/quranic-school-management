import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { withBaseScratch } from "./scratch-db";

/**
 * V5-7.02 (M1, 0033) — La file d'arbitrage d'identité.
 *
 * Cette migration ne fusionne personne : elle propose, et laisse la direction
 * décider. Ce fichier vérifie exactement cela, sur une base jetable qui porte
 * les tables de la plateforme V3 (`platform_users`, `migration_identity_map`)
 * que la base de recette n'a pas.
 *
 *  1. **elle ne touche à personne** — les lignes de `users` et `aq_users` sont
 *     identiques avant et après la montee, empreintes comparées ;
 *  2. **elle propose ce qu'elle dit proposer** — adresse partagée entre les deux
 *     écoles, adresse déjà portée par un compte canonique, numéro partagé,
 *     empreinte illisible, correspondance orpheline ;
 *  3. **elle n'expose aucune donnée personnelle** — la vue ne rend que des
 *     identifiants et une raison ;
 *  4. **un arbitrage se signe** — « rattacher » sans cible est refusé, un
 *     arbitrage apparaît ensuite dans la vue, et se modifie au lieu de s'empiler.
 */

const MIGRATION = resolve(process.cwd(), "drizzle", "0033_v5_identity_queue.sql");

/** Les tables de la plateforme V3, absentes du socle de recette. */
const PLATEFORME = `
create table if not exists platform_users (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  name text not null,
  password_hash text not null,
  status text not null default 'active',
  created_at timestamptz not null default now()
);
create table if not exists migration_identity_map (
  id serial primary key,
  platform_user_id uuid,
  source_system text not null,
  source_user_id bigint not null,
  unique (source_system, source_user_id)
);
`;

const SCRYPT = `${"a".repeat(32)}:${"b".repeat(128)}`;

/** Empreinte des deux tables héritées : c'est la preuve qu'on n'a rien déplacé. */
async function empreinteHeritee(query: (sql: string) => Promise<{ rows: { s: string }[] }>): Promise<string> {
  const users = await query(
    "select coalesce(md5(string_agg(id || '|' || name || '|' || email || '|' || role || '|' || password_hash, ',' order by id)), 'vide') as s from public.users",
  );
  const aq = await query(
    "select coalesce(md5(string_agg(id || '|' || name || '|' || email || '|' || role || '|' || password_hash, ',' order by id)), 'vide') as s from public.aq_users",
  );
  return `${users.rows[0].s}/${aq.rows[0].s}`;
}

async function semer(query: (sql: string, params?: unknown[]) => Promise<unknown>) {
  await query("delete from migration_identity_map");
  await query("delete from public.aq_users");
  await query("delete from public.users");
  await query("delete from platform_users");

  await query("insert into platform_users (email, name, password_hash) values ($1, $2, $3)", [
    "amina.haddad@exemple.test", "Amina Haddad", SCRYPT,
  ]);

  // Otrojah : trois comptes, dont une adresse écrite autrement.
  await query(
    "insert into public.users (name, email, password_hash, role, phone, language) values ($1,$2,$3,$4,$5,$6)",
    ["Amina Haddad", "Amina.Haddad@Exemple.test ", SCRYPT, "parent", "514-555-0101", "fr"],
  );
  await query(
    "insert into public.users (name, email, password_hash, role, phone, language) values ($1,$2,$3,$4,$5,$6)",
    ["Youssef Karim", "youssef.karim@exemple.test", "d41d8cd98f00b204e9800998ecf8427e", "teacher", "514 555 0202", "fr"],
  );
  await query(
    "insert into public.users (name, email, password_hash, role, phone, language) values ($1,$2,$3,$4,$5,$6)",
    ["Bilal Sow", "bilal.sow@exemple.test", SCRYPT, "parent", "438-555-0303", "fr"],
  );

  // Ahl Al-Quran : le même Bilal, et la même adresse qu'Otrojah.
  await query(
    "insert into public.aq_users (name, email, password_hash, role, phone, language) values ($1,$2,$3,$4,$5,$6)",
    ["Bilal Sow", "bilal.sow@exemple.test", SCRYPT, "student", "+1 438 555 0303", "ar"],
  );
  await query(
    "insert into public.aq_users (name, email, password_hash, role, phone, language) values ($1,$2,$3,$4,$5,$6)",
    ["Amina Haddad", "amina.haddad@exemple.test", SCRYPT, "student", null, "ar"],
  );

  // Une correspondance enregistrée vers un compte canonique inexistant.
  await query(
    "insert into migration_identity_map (source_system, source_user_id, platform_user_id) values ('users', 3, null)",
  );
}

describe("0033, la file d'arbitrage", () => {
  it("propose sans toucher à personne", async () => {
    await withBaseScratch("identite", async (base) => {
      await base.query(PLATEFORME);
      // La vue vide de la première montee, puis la vue complète une fois les
      // tables de la plateforme en place : la migration se rejoue sans dommage.
      await base.query(readFileSync(MIGRATION, "utf8"));
      expect(await base.query("select count(*)::int as n from identity_proposals")).toMatchObject({ rows: [{ n: 0 }] });

      await semer(base.query as never);
      const avant = await empreinteHeritee(base.query as never);

      await base.query(readFileSync(MIGRATION, "utf8"));

      expect(await empreinteHeritee(base.query as never)).toBe(avant);

      const { rows } = await base.query<{ kind: string; source_system: string; source_user_id: string; raison: string }>(
        "select kind, source_system, source_user_id, raison from identity_proposals order by kind, source_system, source_user_id",
      );
      const parType = (kind: string) => rows.filter((row) => row.kind === kind);

      // Adresse partagée entre les deux écoles : une proposition par paire.
      expect(parType("email-partagee").length).toBeGreaterThanOrEqual(2);
      // Adresse identique à un compte canonique (casse et espaces compris).
      expect(rows.some((row) => row.raison.includes("compte canonique"))).toBe(true);
      // Numéro partagé : indice faible, jamais une preuve.
      expect(parType("telephone-partage").length).toBe(1);
      expect(parType("telephone-partage")[0].raison).toContain("numero identique");
      // Empreinte illisible : un seul compte concerné ici.
      const illisibles = parType("empreinte-inconnue");
      expect(illisibles).toHaveLength(1);
      expect(illisibles[0].source_system).toBe("users");
      expect(illisibles[0].raison).toContain("md5 sans sel");
      // Correspondance orpheline.
      expect(parType("correspondance-orpheline")).toHaveLength(1);
    });
  });

  it("n'expose ni adresse, ni téléphone, ni empreinte", async () => {
    await withBaseScratch("identite-colonnes", async (base) => {
      await base.query(PLATEFORME);
      await semer(base.query as never);
      await base.query(readFileSync(MIGRATION, "utf8"));

      const { rows } = await base.query<{ column_name: string }>(
        "select column_name from information_schema.columns where table_schema = 'public' and table_name = 'identity_proposals'",
      );
      const colonnes = rows.map((row) => row.column_name).sort();
      expect(colonnes).toEqual([
        "candidate_platform_user_id", "confiance", "decided_at", "decision", "kind", "raison", "source_system", "source_user_id",
      ]);
      // Ce qui sort de la vue ne contient aucune adresse.
      const dump = JSON.stringify(
        (await base.query("select * from identity_proposals limit 10")).rows,
      );
      expect(dump).not.toContain("@exemple.test");
      expect(dump).not.toContain("514");
      expect(dump).not.toContain(SCRYPT.slice(0, 20));
    });
  });

  it("signe un arbitrage, et le refuse s'il est vide de sens", async () => {
    await withBaseScratch("identite-decisions", async (base) => {
      await base.query(PLATEFORME);
      await semer(base.query as never);
      await base.query(readFileSync(MIGRATION, "utf8"));

      // « Rattacher » exige une cible : sinon on rattacherait à personne.
      await expect(
        base.query(
          "insert into identity_decisions (kind, source_system, source_user_id, decision) values ('email-partagee', 'users', 1, 'rattacher')",
        ),
      ).rejects.toThrow(/identity_decisions_target_check/);

      const cible = await base.query<{ id: string }>("select id from platform_users limit 1");
      await base.query(
        "insert into identity_decisions (kind, source_system, source_user_id, platform_user_id, decision, note, decided_by) values ('email-partagee', 'users', 1, $1, 'rattacher', 'meme personne', 7)",
        [cible.rows[0].id],
      );

      const { rows } = await base.query<{ decision: string }>(
        "select decision from identity_proposals where kind = 'email-partagee' and source_system = 'users' and source_user_id = 1",
      );
      expect(rows.length).toBeGreaterThan(0);
      expect(rows.every((row) => row.decision === "rattacher")).toBe(true);

      // Redécider modifie l'arbitrage : on n'empile pas deux vérités.
      await base.query(
        "update identity_decisions set decision = 'ignorer', platform_user_id = null where source_system = 'users' and source_user_id = 1",
      );
      const apres = await base.query<{ n: number }>("select count(*)::int as n from identity_decisions");
      expect(apres.rows[0].n).toBe(1);
    });
  });

  it("se défait sans rien perdre : la descente laisse les comptes intacts", async () => {
    await withBaseScratch("identite-retour", async (base) => {
      await base.query(PLATEFORME);
      await semer(base.query as never);
      const avant = await empreinteHeritee(base.query as never);
      await base.query(readFileSync(MIGRATION, "utf8"));
      await base.query(readFileSync(resolve(process.cwd(), "drizzle", "0033_v5_identity_queue.down.sql"), "utf8"));

      const reste = await base.query("select to_regclass('public.identity_proposals') as v, to_regclass('public.identity_decisions') as t");
      expect(reste.rows[0]).toEqual({ v: null, t: null });
      expect(await empreinteHeritee(base.query as never)).toBe(avant);
    });
  });
});
