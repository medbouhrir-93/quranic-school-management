import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Client } from "pg";
import { creerBaseScratch, type BaseScratch } from "./scratch-db";

/**
 * V5-6.51 — Le garde-fou est RÉAFFIRMÉ, sans condition.
 *
 * Deux livraisons rouges de suite sur le même test, chez le client :
 *   `la base refuse elle-même une annulation sans motif (garde-fou 0018)`
 *    → promise resolved "Result{ command: 'UPDATE' }" instead of rejecting
 *
 * 0018 créait la contrainte seulement si son nom était libre. 0021 la
 * remplaçait si son texte différait de la règle canonique. Les deux raisonnent
 * sur des **signes** : un nom, un texte. Un garde-fou de façade peut porter le
 * bon nom et citer tous les bons mots tout en ne s'appliquant jamais — ici la
 * règle est écrite pour `'Cancelled'` (majuscule), donc `status = 'cancelled'`
 * passe à côté.
 *
 * Ce que ce fichier prouve :
 *  1. la façade EST acceptée par une comparaison de texte — c'est le défaut ;
 *  2. sur cette base, une annulation sans motif est acceptée — le rouge ;
 *  3. après 0022, elle est REFUSÉE par la base, et une annulation motivée passe ;
 *  4. 0022 est rejouable sans effet ;
 *  5. l'historique n'est jamais réécrit : une ligne fautive antérieure reste
 *     intacte, la contrainte reste active (NOT VALID) et s'applique aux
 *     écritures suivantes.
 */

/**
 * V5-6.77 — Base jetable : la contrainte de façade posée ici sur `expenses`
 * n'existe que le temps de ce fichier.
 */
let base: BaseScratch;

const SQL_0018 = readFileSync(resolve(process.cwd(), "drizzle/0018_v5_finance_cancellation.sql"), "utf8");
const SQL_0022 = readFileSync(resolve(process.cwd(), "drizzle/0022_v5_cancellation_guard_enforced.sql"), "utf8");

let pg: Client;
const creees: number[] = [];

/**
 * La règle écrite pour un autre littéral : elle cite `cancelled_by`,
 * `btrim(cancel_reason)` et `status_before_cancel IS NULL`, donc toute
 * comparaison de texte la croit bonne — et elle ne s'applique jamais.
 */
async function contrainteDeFacade() {
  await pg.query("ALTER TABLE expenses DROP CONSTRAINT IF EXISTS expenses_cancellation_check");
  await pg.query(
    `ALTER TABLE expenses ADD CONSTRAINT expenses_cancellation_check CHECK (
       status <> 'Cancelled'
       OR (cancelled_at IS NOT NULL
           AND cancelled_by IS NOT NULL
           AND cancel_reason IS NOT NULL
           AND btrim(cancel_reason) IS NOT NULL
           AND status_before_cancel IS NULL)
     )`
  );
}

async function definition() {
  const result = await pg.query(
    "SELECT pg_get_constraintdef(oid) AS d, convalidated FROM pg_constraint WHERE conname = 'expenses_cancellation_check'"
  );
  return result.rows[0] as { d: string; convalidated: boolean };
}

async function semer(categorie: string, annulee = false) {
  const result = await pg.query(
    annulee
      ? "INSERT INTO expenses (category, vendor, amount, date, status, cancelled_at, cancelled_by) VALUES ($1,'V551',1000,current_date,'cancelled',now(),1) RETURNING id"
      : "INSERT INTO expenses (category, vendor, amount, date) VALUES ($1,'V551',1000,current_date) RETURNING id",
    [categorie]
  );
  creees.push(result.rows[0].id);
  return result.rows[0].id as number;
}

beforeAll(async () => {
  base = await creerBaseScratch("cancel-guard-enforced");
  pg = new Client({ connectionString: base.url });
  await pg.connect();
});

afterAll(async () => {
  for (const id of creees) await pg.query("DELETE FROM expenses WHERE id = $1", [id]).catch(() => undefined);
  await pg.end().catch(() => undefined);
  await base.detruire();
});

describe("garde-fou d'annulation : 0022 ne devine plus, elle réaffirme", () => {
  it("reproduit le défaut : une façade porte tous les mots de la règle et ne s'applique pas", async () => {
    await contrainteDeFacade();
    const facade = await definition();
    expect(facade.d).toMatch(/cancelled_by IS NOT NULL/);
    expect(facade.d).toMatch(/btrim\(cancel_reason\)/);
    expect(facade.d).toMatch(/status_before_cancel IS NULL/);

    const id = await semer("V551-facade");
    // Le rouge exact du client : la base accepte une annulation sans motif.
    await expect(
      pg.query("UPDATE expenses SET status = 'cancelled' WHERE id = $1", [id])
    ).resolves.toBeTruthy();
  });

  it("après 0022, la base refuse elle-même une annulation sans motif", async () => {
    const id = await semer("V551-reparee");
    await pg.query(SQL_0022);

    const apres = await definition();
    expect(apres.d).toMatch(new RegExp("status = 'cancelled'"));

    // Sans motif, ni date, ni auteur : refusé par PostgreSQL.
    await expect(pg.query("UPDATE expenses SET status = 'cancelled' WHERE id = $1", [id])).rejects.toThrow(
      /expenses_cancellation_check/
    );
    // Motif trop court : refusé aussi.
    await expect(
      pg.query(
        "UPDATE expenses SET status = 'cancelled', cancelled_at = now(), cancelled_by = 1, cancel_reason = 'erreur' WHERE id = $1",
        [id]
      )
    ).rejects.toThrow(/expenses_cancellation_check/);
    // Motif recevable : accepté, la trace est complète.
    await pg.query(
      "UPDATE expenses SET status = 'cancelled', cancelled_at = now(), cancelled_by = 1, cancel_reason = 'montant saisi deux fois' WHERE id = $1",
      [id]
    );
    const ligne = await pg.query("SELECT status, cancel_reason FROM expenses WHERE id = $1", [id]);
    expect(ligne.rows[0]).toMatchObject({ status: "cancelled", cancel_reason: "montant saisi deux fois" });
  });

  it("est rejouable : deux exécutions donnent exactement le même état", async () => {
    const avant = await definition();
    await pg.query(SQL_0022);
    const apres = await definition();
    expect(apres.d).toBe(avant.d);
  });

  it("ne réécrit jamais l'historique : la ligne fautive reste, le garde-fou s'applique quand même", async () => {
    await contrainteDeFacade();
    const ancienne = await semer("V551-historique", true);
    const total = await pg.query("SELECT count(*)::int AS n FROM expenses");

    await pg.query(SQL_0022);

    // La ligne antérieure est intacte, à l'identique.
    const gardee = await pg.query("SELECT status, cancel_reason, cancelled_by FROM expenses WHERE id = $1", [ancienne]);
    expect(gardee.rows[0]).toMatchObject({ status: "cancelled", cancel_reason: null, cancelled_by: 1 });
    const apres = await pg.query("SELECT count(*)::int AS n FROM expenses");
    expect(apres.rows[0].n).toBe(total.rows[0].n);

    // La contrainte n'a pas pu être validée sur l'historique… et elle est
    // pourtant ACTIVE pour les écritures suivantes : c'est tout l'intérêt du
    // NOT VALID.
    const etat = await definition();
    expect(etat.convalidated).toBe(false);
    const neuve = await semer("V551-apres");
    await expect(pg.query("UPDATE expenses SET status = 'cancelled' WHERE id = $1", [neuve])).rejects.toThrow(
      /expenses_cancellation_check/
    );
  });

  it("0018, 0021 et 0022 énoncent la même règle, mot pour mot", () => {
    const SQL_0021 = readFileSync(resolve(process.cwd(), "drizzle/0021_v5_cancellation_guard_strict.sql"), "utf8");
    const regle = (sql: string) => {
      const trouvee = sql.match(/\(status = '{1,2}cancelled'{1,2}[\s\S]*?status_before_cancel IS NULL\)/);
      expect(trouvee).not.toBeNull();
      return (trouvee as RegExpMatchArray)[0].replace(/''/g, "'").replace(/\s+/g, "").replace(/::text/g, "");
    };
    expect(regle(SQL_0022)).toBe(regle(SQL_0021));
    expect(regle(SQL_0022)).toBe(regle(SQL_0018));
  });
});
