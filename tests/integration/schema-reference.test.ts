import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Client } from "pg";
import {
  comparerEmpreintes,
  empreindreSchema,
  rapportDivergences,
  resumeDivergences,
  type Empreinte,
} from "./schema-snapshot";
import { carteDesGaranties } from "./migration-attribution";

/**
 * V5-6.77 — Le schéma déployé est une DONNÉE COMPARÉE, plus une opinion.
 *
 * `drizzle/schema-reference.json` est l'empreinte du schéma produit par
 * l'application complète des migrations (socle pré-V5 + 0001…00xx). Ce test
 * compare la base fonctionnelle de test à cette référence.
 *
 * Ce qu'il attrape, et qu'aucun test précédent n'attrapait :
 *   · une migration qui supprime une contrainte sans la recréer ;
 *   · une migration oubliée dans le dépôt (le schéma ne correspond plus) ;
 *   · une référence périmée après une migration volontaire
 *     (`UPDATE_SCHEMA_REFERENCE=1 npx vitest run` pour l'accepter sciemment).
 *
 * Le rapport nomme la table, l'objet, sa définition attendue et sa définition
 * réelle — et, pour un objet disparu, la migration qui devait le garantir quand
 * elle est identifiable par son nom (`<table>_<sujet>`).
 */
const URL_TEST = process.env.DATABASE_URL;

describe("schéma déployé", () => {
  it("correspond à la référence enregistrée après application de toutes les migrations", async () => {
    expect(URL_TEST).toBeTruthy();
    const reference = JSON.parse(
      readFileSync(resolve(process.cwd(), "drizzle/schema-reference.json"), "utf8"),
    ) as Empreinte;

    const client = new Client({ connectionString: URL_TEST });
    await client.connect();
    let vive: Empreinte;
    try {
      vive = await empreindreSchema(client);
    } finally {
      await client.end().catch(() => undefined);
    }

    const divergences = comparerEmpreintes(reference, vive);
    expect(
      divergences.length,
      rapportDivergences(divergences, {
        fichier: "drizzle/schema-reference.json",
        migrationCandidates: carteDesGaranties(),
      }),
    ).toBe(0);
    expect(resumeDivergences(divergences)).toBe("");
    expect(vive.objets.length).toBe(reference.objets.length);
  });

  it("porte les six garde-fous financiers, actifs et validés", async () => {
    const client = new Client({ connectionString: URL_TEST });
    await client.connect();
    try {
      const { rows } = await client.query<{ table: string; nom: string; valide: boolean }>(
        `SELECT c.relname AS table, con.conname AS nom, con.convalidated AS valide
           FROM pg_constraint con
           JOIN pg_class c ON c.oid = con.conrelid
           JOIN pg_namespace n ON n.oid = c.relnamespace
          WHERE n.nspname = 'public' AND con.contype = 'c'
            AND con.conname LIKE '%_cancellation_check'
          ORDER BY c.relname`,
      );
      expect(rows.map((r) => r.table)).toEqual([
        "aq_school_expenses",
        "aq_tuition_payments",
        "expenses",
        "payments",
        "school_other_income",
        "teacher_payroll",
      ]);
      for (const ligne of rows) expect(ligne.valide, `${ligne.nom} doit être validée`).toBe(true);

      // Et ils agissent vraiment : une annulation sans motif est refusée par la
      // base elle-même. Tout se passe dans une transaction annulée : la base de
      // test ne garde aucune trace de cette démonstration.
      await client.query("BEGIN");
      try {
        const { rows: cree } = await client.query<{ id: number }>(
          `INSERT INTO expenses (category, vendor, amount, date, notes)
           VALUES ('Fournitures', 'V677 Garde-fou', 1000, '2026-12-03', 'démonstration')
           RETURNING id`,
        );
        await expect(
          client.query(
            `UPDATE expenses SET status = 'cancelled', cancelled_at = now() WHERE id = $1`,
            [cree[0].id],
          ),
        ).rejects.toThrow(/expenses_cancellation_check/);
      } finally {
        await client.query("ROLLBACK").catch(() => undefined);
      }
    } finally {
      await client.end().catch(() => undefined);
    }
  });
});
