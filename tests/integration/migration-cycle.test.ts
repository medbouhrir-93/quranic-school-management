import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { Client } from "pg";
import { construireBase, creerBaseScratch, migrationsV5 } from "./scratch-db";
import { comparerEmpreintes, empreindreSchema, rapportDivergences, type Empreinte } from "./schema-snapshot";

/**
 * V5-6.77 — Le cycle de vie complet du schéma, en une base jetable.
 *
 * Le lot 6.76 a échoué à l'installation, mais aussi à la recette de son propre
 * retour arrière : un code de sortie 0 ne dit rien de l'état obtenu. Ce fichier
 * vérifie donc ce qu'aucun autre ne vérifiait :
 *
 *   1. INSTALLATION NEUVE     socle pré-V5 + migrations → schéma de référence ;
 *   2. DOUBLE EXÉCUTION       rejouer toutes les migrations ne change rien
 *                             (idempotence réelle, pas déclarée) ;
 *   3. DONNÉES HISTORIQUES    les lignes d'avant V5 survivent, intactes ;
 *   4. RETOUR ARRIÈRE         tous les `*.down.sql`, du plus récent au plus
 *                             ancien, ne retirent que les objets V5 ;
 *   5. RÉINSTALLATION         après retour arrière complet, les migrations
 *                             redonnent exactement le schéma de référence.
 */
const DOSSIER = resolve(process.cwd(), "drizzle");

function reference(): Empreinte {
  return JSON.parse(readFileSync(resolve(DOSSIER, "schema-reference.json"), "utf8")) as Empreinte;
}

function telechargements(): string[] {
  return readdirSync(DOSSIER)
    .filter((f) => /^\d{4}_v5_.*\.down\.sql$/.test(f))
    .sort()
    .reverse();
}

async function appliquerTout(client: Client): Promise<void> {
  for (const fichier of migrationsV5()) {
    await client.query(readFileSync(resolve(DOSSIER, fichier), "utf8"));
  }
}

/** Un retour arrière peut refuser d'effacer une donnée : on l'autorise explicitement. */
async function appliquerRetourArriere(client: Client, fichier: string): Promise<void> {
  const sql = readFileSync(resolve(DOSSIER, fichier), "utf8");
  await client.query("BEGIN");
  try {
    await client.query("SET LOCAL my.allow_data_loss = '1'");
    await client.query("SET LOCAL v5.force_down = 'oui'");
    await client.query(sql);
    await client.query("COMMIT");
  } catch (erreur) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw new Error(`retour arrière ${fichier} : ${(erreur as Error).message}`);
  }
}

describe("cycle de vie du schéma", () => {
  it(
    "installation neuve, double exécution, données historiques, retour arrière, réinstallation",
    async () => {
      const base = await creerBaseScratch("cycle-schema", { mode: "vide" });
      const db = base.client;
      try {
        // ── 1. Socle pré-V5, avec des données d'école déjà présentes ─────────
        await construireBase(db, { migrations: false });
        await db.query(
          `INSERT INTO staff (id, name, email, role, hired_at) VALUES (9001, 'V677 Historique', 'histo@example.test', 'teacher', '2024-09-01')`,
        );
        await db.query(
          `INSERT INTO students (admission_no, name, age, gender, level, status, joined_at)
           VALUES ('V677-1', 'Élève Historique', 10, 'female', 'Foundation', 'active', '2025-09-01')`,
        );
        await db.query(
          `INSERT INTO teacher_payroll (school, otrojah_staff_id, period, amount, status, paid_at)
           VALUES ('otrojah', 9001, '2026-10', 1500, 'paid', '2026-10-31')`,
        );
        const avant = await db.query(`SELECT count(*)::int AS n FROM students`);

        // ── 2. Installation neuve ────────────────────────────────────────────
        await appliquerTout(db);
        const apresInstallation = await empreindreSchema(db);
        const divergencesInstallation = comparerEmpreintes(reference(), apresInstallation);
        expect(
          divergencesInstallation.length,
          rapportDivergences(divergencesInstallation, { fichier: "installation neuve" }),
        ).toBe(0);

        // ── 3. Double exécution : aucune migration ne doit dépendre de l'état ─
        await appliquerTout(db);
        const apresRejeu = await empreindreSchema(db);
        expect(comparerEmpreintes(apresInstallation, apresRejeu), "rejeu des migrations").toEqual([]);
        expect(comparerEmpreintes(reference(), apresRejeu)).toEqual([]);

        // ── 4. Données historiques intactes ──────────────────────────────────
        const etudiants = await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM students`);
        expect(etudiants.rows[0].n).toBe(avant.rows[0].n);
        const paie = await db.query(`SELECT amount, status, paid_at FROM teacher_payroll WHERE otrojah_staff_id = 9001`);
        expect(Number(paie.rows[0].amount)).toBe(1500);
        expect(paie.rows[0].status).toBe("paid");
        expect(String(paie.rows[0].paid_at)).toContain("2026-10-31");

        // ── 5. Retour arrière complet, du plus récent au plus ancien ─────────
        for (const fichier of telechargements()) await appliquerRetourArriere(db, fichier);

        // Le retour arrière ne doit avoir détruit AUCUNE donnée historique…
        const etudiantsApres = await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM students`);
        expect(etudiantsApres.rows[0].n).toBe(avant.rows[0].n);
        const staffApres = await db.query(`SELECT name FROM staff WHERE id = 9001`);
        expect(staffApres.rows[0].name).toBe("V677 Historique");
        const paieApres = await db.query(`SELECT amount, status FROM teacher_payroll WHERE otrojah_staff_id = 9001`);
        expect(Number(paieApres.rows[0].amount)).toBe(1500);
        expect(paieApres.rows[0].status).toBe("paid");

        // …et avoir retiré les objets ajoutés par V5.
        const restes = await db.query<{ t: string | null }>(`SELECT to_regclass('public.academic_years') AS t`);
        expect(restes.rows[0].t).toBeNull();

        // ── 6. Réinstallation après retour arrière ───────────────────────────
        await appliquerTout(db);
        const apresReinstallation = await empreindreSchema(db);
        const divergencesReinstallation = comparerEmpreintes(reference(), apresReinstallation);
        expect(
          divergencesReinstallation.length,
          rapportDivergences(divergencesReinstallation, { fichier: "réinstallation après retour arrière" }),
        ).toBe(0);
      } finally {
        await base.detruire();
      }
    },
    180_000,
  );

  it("les six garde-fous sont posés validés dès l'installation neuve", async () => {
    const base = await creerBaseScratch("cycle-gardes", { mode: "vide" });
    try {
      await construireBase(base.client, { migrations: true });
      const { rows } = await base.client.query<{ nom: string; valide: boolean }>(
        `SELECT conname AS nom, convalidated AS valide FROM pg_constraint
          WHERE conname LIKE '%_cancellation_check' ORDER BY conname`,
      );
      expect(rows).toHaveLength(6);
      expect(rows.every((r) => r.valide)).toBe(true);
    } finally {
      await base.detruire();
    }
  }, 120_000);
});
