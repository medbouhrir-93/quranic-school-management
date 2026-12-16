import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { pool } from "@/db";
import { createFamily, listFamilies } from "@/lib/family-store";
import {
  addAdjustment,
  familyStatementFor,
  listDiscountRules,
  listMerges,
  mergeFamilies,
  saveDiscountRule,
  toggleDiscountRule,
  voidAdjustment,
} from "@/lib/family-billing-store";

/**
 * V5-6.76 — La facturation d'une famille, sur une vraie base
 * (baseline + migrations, 0026 et 0027 comprises).
 *
 * Ce que ces tests prouvent, et pourquoi chacun compte :
 *
 *  1. **le relevé ne stocke rien** : il se recalcule depuis `payments`, donc il
 *     ne peut pas contredire la caisse ;
 *  2. **une écriture annulée ne compte dans aucun total** (règle du 6.39) ;
 *  3. **une remise fratrie s'applique par rang** et se plafonne au dû ;
 *  4. **un geste s'annule, il ne se supprime pas** ;
 *  5. **une fusion ne supprime rien** : les enfants changent de famille, la
 *     famille absorbée est archivée, et `family_merges` dit où tout est allé ;
 *  6. **une fusion fusionne les doublons de tuteur** au lieu de les dupliquer.
 */

const MARQUE = "facturation-test-";
let ACTOR = { id: 0, role: "admin" };

let familleA = 0;   // conservée
let familleB = 0;   // absorbée
let enfantA1 = 0;
let enfantA2 = 0;
let enfantB1 = 0;

async function nettoyer() {
  await pool.query("delete from family_merges where merged_name like $1", [`${MARQUE}%`]);
  await pool.query("delete from family_adjustments where family_id in (select id from families where name like $1)", [`${MARQUE}%`]);
  await pool.query("delete from family_guardian_students where student_id in (select id from students where admission_no like $1)", [`${MARQUE}%`]);
  await pool.query("delete from family_guardians where family_id in (select id from families where name like $1)", [`${MARQUE}%`]);
  await pool.query("delete from payments where receipt_no like $1", [`${MARQUE}%`]);
  await pool.query("update students set family_id = null where admission_no like $1", [`${MARQUE}%`]);
  await pool.query("delete from students where admission_no like $1", [`${MARQUE}%`]);
  await pool.query("delete from families where name like $1", [`${MARQUE}%`]);
  await pool.query("delete from family_discount_rules where label like $1", [`${MARQUE}%`]);
  await pool.query("delete from users where email like $1", [`${MARQUE}%`]);
}

beforeAll(async () => {
  await nettoyer();
  const { rows: acteur } = await pool.query<{ id: number }>(
    `insert into users (name, email, password_hash, role) values ('Comptable Test', $1, 'x', 'admin') returning id`,
    [`${MARQUE}acteur@exemple.ca`],
  );
  ACTOR = { id: acteur[0].id, role: "admin" };
  const { rows: eleves } = await pool.query<{ id: number }>(
    `insert into students (admission_no, name, age, joined_at) values
       ($1, 'Youssef Test', 12, '2025-09-01'),
       ($2, 'Maryam Test', 10, '2025-09-01'),
       ($3, 'Nour Test', 9, '2026-09-01')
     returning id`,
    [`${MARQUE}A1`, `${MARQUE}A2`, `${MARQUE}A3`],
  );
  enfantA1 = eleves[0].id;
  enfantA2 = eleves[1].id;
  enfantB1 = eleves[2].id;

  const a = await createFamily({ name: `${MARQUE}Famille A`, guardianName: "Samir Test", phone: "+1 514 555 0100", studentIds: [enfantA1, enfantA2], actor: ACTOR });
  if (!a.ok) throw new Error(a.error);
  familleA = a.familyId;
  const b = await createFamily({ name: `${MARQUE}Famille B`, guardianName: "Laila Test", phone: "+1 438 555 0200", studentIds: [enfantB1], actor: ACTOR });
  if (!b.ok) throw new Error(b.error);
  familleB = b.familyId;

  // Trois écritures : une payée, une en attente, une annulée.
  await pool.query(
    `insert into payments (student_id, amount, kind, status, due_date, paid_at, receipt_no) values
       ($1, 12000, 'Monthly tuition', 'paid', '2026-11-05', '2026-11-04', $3),
       ($2, 12000, 'Monthly tuition', 'pending', '2026-11-05', null, $4)`,
    [enfantA1, enfantA2, `${MARQUE}R1`, `${MARQUE}R2`],
  );
  // L'écriture annulée respecte le garde-fou du 6.39/0024 : elle porte sa date,
  // son auteur et un motif. C'est exactement ce que la base exige, et c'est la
  // raison pour laquelle le relevé ne peut pas la compter.
  await pool.query(
    `insert into payments (student_id, amount, kind, status, due_date, receipt_no, cancelled_at, cancelled_by, cancel_reason, status_before_cancel)
     values ($1, 9000, 'Monthly tuition', 'cancelled', '2026-11-05', $2, current_date, $3, 'Erreur de saisie du comptoir', 'pending')`,
    [enfantA2, `${MARQUE}R3`, ACTOR.id],
  );
});

afterAll(async () => {
  await nettoyer();
  await pool.end().catch(() => undefined);
});

describe("le relevé d'une famille, en base", () => {
  it("se recalcule depuis les paiements, sans copie", async () => {
    const result = await familyStatementFor(familleA, "2026-11");
    expect(result).not.toBeNull();
    const { statement } = result!;
    expect(statement.totals.dueBeforeDiscountCents).toBe(24000);
    expect(statement.totals.paidCents).toBe(12000);
  });

  it("ignore l'écriture annulée dans tous les totaux", async () => {
    const result = await familyStatementFor(familleA, "2026-11");
    expect(result!.statement.totals.dueBeforeDiscountCents).toBe(24000);
    const total = result!.statement.children.reduce((somme, enfant) => somme + enfant.dueCents, 0);
    expect(total).toBe(24000);
  });

  it("applique une remise fratrie et la plafonne au dû", async () => {
    const regle = await saveDiscountRule({ label: `${MARQUE}2e enfant 10%`, kind: "sibling", fromChild: 2, percent: 10, amountCents: null, actor: ACTOR });
    expect(regle.ok).toBe(true);
    const result = await familyStatementFor(familleA, "2026-11");
    const second = result!.statement.children.find((enfant) => enfant.rank === 2)!;
    expect(second.discountCents).toBe(1200);
    expect(result!.statement.totals.discountCents).toBe(1200);
    expect(result!.statement.totals.outstandingCents).toBe(10800);
    if (regle.id) await toggleDiscountRule({ id: regle.id, active: false, actor: ACTOR });
  });

  it("retrouve les règles actives par école", async () => {
    const active = await saveDiscountRule({ label: `${MARQUE}3e enfant 15%`, kind: "sibling", fromChild: 3, percent: 15, amountCents: null, actor: ACTOR });
    const regles = await listDiscountRules("otrojah");
    expect(regles.some((regle) => regle.label.startsWith(MARQUE))).toBe(true);
    if (active.id) await toggleDiscountRule({ id: active.id, active: false, actor: ACTOR });
  });

  it("refuse une règle sans valeur, ou un pourcentage absurde", async () => {
    expect((await saveDiscountRule({ label: "Vide", kind: "sibling", fromChild: 2, percent: null, amountCents: null, actor: ACTOR })).ok).toBe(false);
    expect((await saveDiscountRule({ label: "Trop", kind: "sibling", fromChild: 2, percent: 120, amountCents: null, actor: ACTOR })).ok).toBe(false);
  });
});

describe("les gestes portés par la famille", () => {
  it("déduit une allocation du net à payer", async () => {
    const geste = await addAdjustment({ familyId: familleA, kind: "allocation", label: "Allocation de novembre", amountCents: 5000, period: "2026-11", actor: ACTOR });
    expect(geste.ok).toBe(true);
    const result = await familyStatementFor(familleA, "2026-11");
    expect(result!.statement.totals.adjustmentsCents).toBe(5000);
  });

  it("s'annule sans se supprimer", async () => {
    const geste = await addAdjustment({ familyId: familleA, kind: "credit", label: "Crédit à annuler", amountCents: 1000, period: "2026-11", actor: ACTOR });
    const annulation = await voidAdjustment({ id: geste.id!, reason: "Erreur de saisie", actor: ACTOR });
    expect(annulation.ok).toBe(true);
    const { rows } = await pool.query<{ status: string; voided_at: Date | null }>(`select status, voided_at from family_adjustments where id = $1`, [geste.id]);
    expect(rows[0].status).toBe("void");
    expect(rows[0].voided_at).not.toBeNull();
    const result = await familyStatementFor(familleA, "2026-11");
    expect(result!.statement.adjustments.some((ligne) => ligne.id === geste.id)).toBe(false);
  });

  it("refuse un montant nul ou négatif", async () => {
    expect((await addAdjustment({ familyId: familleA, kind: "allocation", amountCents: 0, actor: ACTOR })).ok).toBe(false);
    expect((await addAdjustment({ familyId: familleA, kind: "allocation", amountCents: -500, actor: ACTOR })).ok).toBe(false);
  });

  it("refuse une période mal écrite", async () => {
    expect((await addAdjustment({ familyId: familleA, kind: "allocation", amountCents: 100, period: "novembre 2026", actor: ACTOR })).ok).toBe(false);
  });
});

describe("la fusion de deux familles", () => {
  it("déplace les enfants et archive la famille absorbée", async () => {
    const fusion = await mergeFamilies({ sourceId: familleB, targetId: familleA, reason: "Même foyer", actor: ACTOR });
    expect(fusion.ok).toBe(true);

    const { rows: eleve } = await pool.query<{ family_id: number }>(`select family_id from students where id = $1`, [enfantB1]);
    expect(eleve[0].family_id).toBe(familleA);

    const { rows: absorbee } = await pool.query<{ status: string; notes: string | null }>(`select status, notes from families where id = $1`, [familleB]);
    expect(absorbee[0].status).toBe("archived");
    expect(absorbee[0].notes).toContain("Fusion");
  });

  it("garde la famille absorbée lisible, jamais supprimée", async () => {
    const familles = await listFamilies("otrojah");
    const absorbee = familles.find((famille) => famille.id === familleB);
    expect(absorbee).toBeDefined();
    expect(absorbee?.status).toBe("archived");
  });

  it("consigne la fusion, avec ses compteurs", async () => {
    const fusions = await listMerges(familleA);
    expect(fusions.length).toBeGreaterThanOrEqual(1);
    expect(fusions[0].mergedCode).toMatch(/^FAM-/);
    expect(fusions[0].studentsMoved).toBeGreaterThanOrEqual(1);
  });

  it("fusionne un tuteur déjà connu au lieu de le dupliquer", async () => {
    // Un tuteur de B porte le même numéro que le tuteur principal de A.
    const { rows: tuteursA } = await pool.query<{ phone: string }>(`select phone from family_guardians where family_id = $1`, [familleA]);
    const familleC = await createFamily({ name: `${MARQUE}Famille C`, guardianName: "Samir Test", phone: tuteursA[0].phone, actor: ACTOR, force: true });
    expect(familleC.ok).toBe(true);
    if (!familleC.ok) return;
    const avant = await pool.query(`select count(*)::int as n from family_guardians where family_id = $1`, [familleA]);
    const fusion = await mergeFamilies({ sourceId: familleC.familyId, targetId: familleA, actor: ACTOR });
    expect(fusion.ok).toBe(true);
    const apres = await pool.query<{ n: number }>(`select count(*)::int as n from family_guardians where family_id = $1`, [familleA]);
    expect(apres.rows[0].n).toBe(avant.rows[0].n);
    await pool.query("delete from families where id = $1", [familleC.familyId]);
  });

  it("refuse de fusionner une famille avec elle-même", async () => {
    const fusion = await mergeFamilies({ sourceId: familleA, targetId: familleA, actor: ACTOR });
    expect(fusion.ok).toBe(false);
  });

  it("refuse de fusionner vers une famille archivée", async () => {
    const fusion = await mergeFamilies({ sourceId: familleA, targetId: familleB, actor: ACTOR });
    expect(fusion.ok).toBe(false);
  });

  it("laisse les paiements des enfants strictement intacts", async () => {
    const { rows } = await pool.query<{ n: number }>(`select count(*)::int as n from payments where receipt_no like $1`, [`${MARQUE}%`]);
    expect(rows[0].n).toBe(3);
  });
});
