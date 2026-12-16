import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { creerBaseScratch, pointerApplication, restaurerApplication, type BaseScratch } from "./scratch-db";

/**
 * V5-6.77B — Isolation des deux écoles, vérifiée et non supposée.
 *
 * Le lot demandait explicitement de tester « l'isolation entre Otrojah et Ahl
 * Al-Quran » après un correctif qui touche au schéma financier. Le risque est
 * concret : les garde-fous d'annulation sont posés sur SIX tables, trois par
 * école, et une migration mal bornée pourrait les mélanger.
 *
 * Ce fichier travaille dans sa propre base (clone du schéma final) et vérifie
 * trois choses, dans les deux sens :
 *   1. une session d'une école n'obtient rien de l'autre (403), même en changeant
 *      le paramètre `school` de la requête ;
 *   2. la lecture d'une école ne rend QUE ses écritures, jamais celles de l'autre ;
 *   3. une écriture d'une école ne peut pas porter sur une table de l'autre :
 *      les six garde-fous sont bien attachés à leur table, pas partagés.
 */
type Identity = { id: number; role: string; name: string } | null;
const state: { otrojah: Identity; aq: Identity } = { otrojah: null, aq: null };

vi.mock("@/lib/auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth")>();
  return { ...actual, getCurrentUser: async () => state.otrojah };
});
vi.mock("@/lib/ahl-alquran/auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/ahl-alquran/auth")>();
  return { ...actual, getAqUser: async () => state.aq };
});

type RouteFinance = typeof import("@/app/api/admin/finance/route");
let route: RouteFinance;
let base: BaseScratch;
const URL_INITIALE = process.env.DATABASE_URL;

const ADMIN_OTROJAH = 977001;
const ADMIN_AQ = 977002;

function requete(school: string) {
  return new NextRequest(`http://test/api/admin/finance?school=${school}`, { method: "GET" });
}

beforeAll(async () => {
  base = await creerBaseScratch("school-isolation");
  pointerApplication(base.url);
  route = await import("@/app/api/admin/finance/route");

  await base.query(
    `INSERT INTO users (id, name, email, password_hash, role) VALUES ($1,'ISO Otrojah','iso.o@example.test','x','admin')
     ON CONFLICT (id) DO NOTHING`,
    [ADMIN_OTROJAH],
  );
  await base.query(
    `INSERT INTO aq_users (id, name, email, password_hash, role, status) VALUES ($1,'ISO AQ','iso.aq@example.test','x','admin','active')
     ON CONFLICT (id) DO NOTHING`,
    [ADMIN_AQ],
  );
  // Une dépense par école, dans les DEUX tables et dans school_other_income,
  // avec des marqueurs qui permettent de reconnaître l'origine de chaque ligne.
  await base.query(
    `INSERT INTO expenses (category, vendor, amount, date, notes, status)
     VALUES ('Fournitures','ISO-OTROJAH-DEPENSE',1100,'2026-11-04','x','paid')`,
  );
  await base.query(
    `INSERT INTO aq_school_expenses (category, vendor, amount, date, notes, status)
     VALUES ('Fournitures','ISO-AQ-DEPENSE',2200,'2026-11-04','x','paid')`,
  );
  await base.query(
    `INSERT INTO school_other_income (school, source, category, amount, date, notes, status)
     VALUES ('otrojah','ISO-OTROJAH-RECETTE','Don',500,'2026-11-04','x','received'),
            ('ahl-alquran','ISO-AQ-RECETTE','Don',600,'2026-11-04','x','received')`,
  );
});

afterAll(async () => {
  await restaurerApplication(URL_INITIALE);
  await base.detruire();
});

describe("isolation Otrojah ⇄ Ahl Al-Quran", () => {
  it("une session Otrojah ne lit rien d'Ahl Al-Quran, et réciproquement", async () => {
    state.otrojah = { id: ADMIN_OTROJAH, role: "admin", name: "ISO Otrojah" };
    state.aq = null;

    const autreEcole = await route.GET(requete("ahl-alquran"));
    expect(autreEcole.status).toBe(403);

    const sienne = await route.GET(requete("otrojah"));
    expect(sienne.status).toBe(200);
    const corps = await sienne.json();
    const texte = JSON.stringify(corps);
    expect(texte).toContain("ISO-OTROJAH-DEPENSE");
    expect(texte).not.toContain("ISO-AQ-DEPENSE");
    expect(texte).not.toContain("ISO-AQ-RECETTE");

    // Sens inverse.
    state.otrojah = null;
    state.aq = { id: ADMIN_AQ, role: "admin", name: "ISO AQ" };

    const autreEcole2 = await route.GET(requete("otrojah"));
    expect(autreEcole2.status).toBe(403);

    const sienne2 = await route.GET(requete("ahl-alquran"));
    expect(sienne2.status).toBe(200);
    const texte2 = JSON.stringify(await sienne2.json());
    expect(texte2).toContain("ISO-AQ-DEPENSE");
    expect(texte2).not.toContain("ISO-OTROJAH-DEPENSE");
    expect(texte2).not.toContain("ISO-OTROJAH-RECETTE");
  });

  it("les six garde-fous sont attachés à leur table, pas partagés entre écoles", async () => {
    const { rows } = await base.query<{ table: string; def: string }>(
      `SELECT c.relname AS table, pg_get_constraintdef(con.oid) AS def
         FROM pg_constraint con
         JOIN pg_class c ON c.oid = con.conrelid
        WHERE con.contype = 'c' AND con.conname LIKE '%_cancellation_check'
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
    // Trois tables par école, et une règle identique partout : la règle est
    // commune, l'objet ne l'est pas.
    for (const ligne of rows) expect(ligne.def).toContain("status_before_cancel IS NULL");
  });

  it("annuler une écriture d'une école ne touche pas la ligne de l'autre", async () => {
    // Otrojah : annulation sans motif → refusée, et la ligne AQ reste intacte.
    await expect(
      base.query(
        `UPDATE expenses SET status = 'cancelled', cancelled_at = now()
          WHERE vendor = 'ISO-OTROJAH-DEPENSE'`,
      ),
    ).rejects.toThrow(/expenses_cancellation_check/);

    await expect(
      base.query(
        `UPDATE aq_school_expenses SET status = 'cancelled', cancelled_at = now()
          WHERE vendor = 'ISO-AQ-DEPENSE'`,
      ),
    ).rejects.toThrow(/aq_school_expenses_cancellation_check/);

    const restes = await base.query<{ vendor: string; status: string }>(
      `SELECT vendor, status FROM expenses WHERE vendor LIKE 'ISO-%'
       UNION ALL
       SELECT vendor, status FROM aq_school_expenses WHERE vendor LIKE 'ISO-%'
       ORDER BY 1`,
    );
    expect(restes.rows).toEqual([
      { vendor: "ISO-AQ-DEPENSE", status: "paid" },
      { vendor: "ISO-OTROJAH-DEPENSE", status: "paid" },
    ]);
  });
});
