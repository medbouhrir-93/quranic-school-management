import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Client } from "pg";
import { creerBaseScratch, type BaseScratch } from "./scratch-db";

/**
 * V5-6.47 — Le garde-fou d'annulation est réparé, pas supposé.
 *
 * L'incident de recette (2026-12-01, chez le client) :
 *   `finance-cancellation.test.ts > la base refuse elle-même une annulation sans
 *    motif` échouait là-bas seulement, parce que la base portait déjà
 *    `expenses_cancellation_check` dans une version **plus faible**. La migration
 *    0018 n'ajoute sa contrainte que « si aucune contrainte de ce nom n'existe » :
 *    elle la voyait, la croyait bonne, et passait son chemin.
 *
 * Ce que ce fichier prouve, sur une base volontairement abîmée comme la sienne :
 *  1. 0021 **remplace** une contrainte trop faible ;
 *  2. après elle, une annulation sans motif est refusée par la base ;
 *  3. une annulation motivée passe toujours ;
 *  4. une deuxième exécution ne touche plus rien (idempotence) ;
 *  5. 0018 et 0021 portent la **même** règle : la comparaison de textes, faite
 *     ici, empêche les deux fichiers de diverger au prochain lot.
 */
/**
 * V5-6.77 — Base jetable : ce fichier abîme volontairement `expenses` (contrainte
 * de façade) avant de la réparer. Le faire sur la base partagée revenait à
 * dépendre de la bonne exécution du nettoyage.
 */
let base: BaseScratch;

const SQL_0018 = readFileSync(resolve(process.cwd(), "drizzle/0018_v5_finance_cancellation.sql"), "utf8");
const SQL_0021 = readFileSync(resolve(process.cwd(), "drizzle/0021_v5_cancellation_guard_strict.sql"), "utf8");

/**
 * La règle d'annulation, réduite à ses mots : espaces, guillemets échappés et
 * casts retirés. 0018 l'écrit dans un `format()` (guillemets doublés), 0021
 * l'écrit directement — les deux doivent dire exactement la même chose.
 */
function regleNormalisee(sql: string): string {
  const trouvee = sql.match(/\(status = '{1,2}cancelled'{1,2}[\s\S]*?status_before_cancel IS NULL\)/);
  expect(trouvee).not.toBeNull();
  return (trouvee as RegExpMatchArray)[0]
    .replace(/''/g, "'")
    .replace(/\s+/g, "")
    .replace(/::text/g, "");
}

let pg: Client;
let expenseId: number;
let cle: string;

/**
 * La contrainte telle que la base du client la portait : une annulation doit
 * être datée, c'est tout. Ni auteur, ni motif — donc un garde-fou de façade.
 */
async function contrainteFaible() {
  await pg.query("ALTER TABLE expenses DROP CONSTRAINT IF EXISTS expenses_cancellation_check");
  await pg.query(
    "ALTER TABLE expenses ADD CONSTRAINT expenses_cancellation_check CHECK (status <> 'cancelled' OR cancelled_at IS NOT NULL)"
  );
}

beforeAll(async () => {
  base = await creerBaseScratch("cancel-guard-repair");
  pg = new Client({ connectionString: base.url });
  await pg.connect();
});

afterAll(async () => {
  if (expenseId) await pg.query("DELETE FROM expenses WHERE id = $1", [expenseId]).catch(() => undefined);
  await pg.end().catch(() => undefined);
  await base.detruire();
});

describe("garde-fou d'annulation : 0021 répare une base abîmée", () => {
  it("0018 et 0021 énoncent exactement la même règle", () => {
    expect(regleNormalisee(SQL_0021)).toBe(regleNormalisee(SQL_0018));
  });

  it("remplace une contrainte trop faible, puis la base refuse l'annulation sans motif", async () => {
    // On abîme volontairement la base comme celle du client : une date et un
    // auteur suffisent, aucun motif n'est exigé.
    await contrainteFaible();
    const avant = await pg.query("SELECT pg_get_constraintdef(oid) AS d FROM pg_constraint WHERE conname = 'expenses_cancellation_check'");
    cle = String(avant.rows[0].d);
    expect(cle).not.toMatch(/btrim/);

    const created = await pg.query("INSERT INTO expenses (category, vendor, amount, date) VALUES ('V547','V547',1000,current_date) RETURNING id");
    expenseId = created.rows[0].id;

    // La réparation.
    await pg.query(SQL_0021);

    const apres = await pg.query("SELECT pg_get_constraintdef(oid) AS d FROM pg_constraint WHERE conname = 'expenses_cancellation_check'");
    expect(String(apres.rows[0].d)).toMatch(/btrim/);

    // Sans motif : refusé par la base elle-même, pas par l'application.
    await expect(
      pg.query("UPDATE expenses SET status = 'cancelled', cancelled_at = now(), cancelled_by = 1 WHERE id = $1", [expenseId])
    ).rejects.toThrow(/expenses_cancellation_check/);
    // Motif trop court : refusé aussi.
    await expect(
      pg.query(
        "UPDATE expenses SET status = 'cancelled', cancelled_at = now(), cancelled_by = 1, cancel_reason = 'erreur' WHERE id = $1",
        [expenseId]
      )
    ).rejects.toThrow(/expenses_cancellation_check/);
    // Motif recevable : accepté.
    await pg.query(
      "UPDATE expenses SET status = 'cancelled', cancelled_at = now(), cancelled_by = 1, cancel_reason = 'montant saisi deux fois' WHERE id = $1",
      [expenseId]
    );
    const ligne = await pg.query("SELECT status, cancel_reason FROM expenses WHERE id = $1", [expenseId]);
    expect(ligne.rows[0]).toMatchObject({ status: "cancelled", cancel_reason: "montant saisi deux fois" });
  });

  it("ne touche plus rien à la deuxième exécution", async () => {
    await pg.query(SQL_0021);
    const apres = await pg.query("SELECT pg_get_constraintdef(oid) AS d FROM pg_constraint WHERE conname = 'expenses_cancellation_check'");
    expect(String(apres.rows[0].d)).toMatch(/btrim/);
  });

  it("ne réécrit pas l'histoire, et ne bloque plus l'installation (6.70)", async () => {
    // V5-6.70 — Avant, 0021 LEVAIT une exception : une seule écriture ancienne
    // annulée sans motif faisait échouer toute l'installation, sur un passé que
    // l'école ne pouvait plus corriger depuis l'interface. Le contrat est
    // maintenant celui de 0024, appliqué à 0018 et 0021 : la règle remplace la
    // faible, reste ACTIVE, et n'est pas « validée » sur ces lignes-là.
    await contrainteFaible();
    const fautive = await pg.query(
      "INSERT INTO expenses (category, vendor, amount, date, status, cancelled_at, cancelled_by) VALUES ('V547','V547-faute',1000,current_date,'cancelled',now(),1) RETURNING id"
    );
    const idFautive = fautive.rows[0].id;

    await pg.query(SQL_0021); // ne lève plus

    // 1. La ligne fautive est intacte : aucune réécriture de l'historique.
    const ligne = await pg.query("SELECT status, cancel_reason, cancelled_by FROM expenses WHERE id = $1", [idFautive]);
    expect(ligne.rows[0]).toMatchObject({ status: "cancelled", cancel_reason: null, cancelled_by: 1 });

    // 2. La contrainte porte la règle complète, et reste ACTIVE : seule sa
    //    validation sur l'historique n'a pas pu aboutir.
    const con = await pg.query(
      "SELECT pg_get_constraintdef(oid) AS d, convalidated FROM pg_constraint WHERE conname = 'expenses_cancellation_check'"
    );
    expect(String(con.rows[0].d)).toMatch(/btrim/);
    expect(con.rows[0].convalidated).toBe(false);

    // 3. Une écriture NOUVELLE est refusée : c'est ce qui protège l'école.
    const neuve = await pg.query("INSERT INTO expenses (category, vendor, amount, date) VALUES ('V547','V547-neuve',1000,current_date) RETURNING id");
    await expect(
      pg.query("UPDATE expenses SET status = 'cancelled' WHERE id = $1", [neuve.rows[0].id])
    ).rejects.toThrow(/expenses_cancellation_check/);

    // Nettoyage : les deux lignes de ce test, puis la base remise en état.
    await pg.query("DELETE FROM expenses WHERE id = ANY($1::int[])", [[idFautive, neuve.rows[0].id]]);
    await pg.query("ALTER TABLE expenses DROP CONSTRAINT IF EXISTS expenses_cancellation_check");
    await pg.query(SQL_0021);
  });
});
