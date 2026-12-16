import { describe, expect, it } from "vitest";
import {
  discountFor,
  familyStatement,
  mergeNote,
  planFamilyMerge,
  ruleForRank,
  siblingRanks,
  statementCsvRows,
  type DiscountRule,
  type MergeFamily,
} from "@/lib/family-billing";

/**
 * V5-6.76 — L'argent d'une famille, sans base de données.
 *
 * Cinq choses à prouver :
 *
 *  1. **l'ordre des enfants est déterministe** — changer cet ordre change qui
 *     paie moins, donc il ne peut pas dépendre de l'affichage ;
 *  2. **la règle la plus précise gagne**, et la remise est plafonnée au dû ;
 *  3. **un geste ne rend jamais le dû négatif** : le surplus devient un crédit,
 *     affiché comme tel ;
 *  4. **un geste d'un mois précis ne s'applique pas à un autre mois** ;
 *  5. **la fusion ne supprime rien** et refuse de fusionner une famille avec
 *     elle-même.
 */

const regle10: DiscountRule = { id: 1, label: "Fratrie — 2e enfant 10 %", kind: "sibling", fromChild: 2, percent: 10, amountCents: null, active: true };
const regle15: DiscountRule = { id: 2, label: "Fratrie — 3e enfant 15 %", kind: "sibling", fromChild: 3, percent: 15, amountCents: null, active: true };

const enfants = [
  { id: 3, name: "Amina Haddad", admissionNo: "A1043", joinedAt: "2026-09-01", dueCents: 12000, paidCents: 0 },
  { id: 1, name: "Youssef Haddad", admissionNo: "A1041", joinedAt: "2025-09-01", dueCents: 12000, paidCents: 12000 },
  { id: 2, name: "Maryam Haddad", admissionNo: "A1042", joinedAt: "2025-09-01", dueCents: 12000, paidCents: 0 },
];

describe("l'ordre des enfants", () => {
  it("classe par inscription la plus ancienne, puis par numéro d'admission", () => {
    const rangs = siblingRanks(enfants);
    expect(rangs.get(1)).toBe(1); // inscrit en 2025, A1041
    expect(rangs.get(2)).toBe(2); // inscrit en 2025, A1042
    expect(rangs.get(3)).toBe(3); // inscrit en 2026
  });

  it("ne dépend pas de l'ordre dans lequel l'écran envoie les enfants", () => {
    const inverse = [...enfants].reverse();
    expect([...siblingRanks(inverse).entries()].sort()).toEqual([...siblingRanks(enfants).entries()].sort());
  });
});

describe("la remise fratrie", () => {
  it("ne s'applique qu'à partir du rang prévu", () => {
    expect(ruleForRank([regle10, regle15], 1)).toBeNull();
    expect(ruleForRank([regle10, regle15], 2)?.percent).toBe(10);
    expect(ruleForRank([regle10, regle15], 3)?.percent).toBe(15);
  });

  it("ignore une règle désactivée", () => {
    expect(ruleForRank([{ ...regle10, active: false }], 2)).toBeNull();
  });

  it("plafonne la remise à ce que l'enfant doit", () => {
    expect(discountFor(12000, regle10)).toBe(1200);
    expect(discountFor(500, regle10)).toBe(50);
    expect(discountFor(0, regle10)).toBe(0);
    expect(discountFor(12000, { ...regle10, percent: null, amountCents: 999999 })).toBe(12000);
  });
});

describe("le relevé consolidé", () => {
  it("applique les remises par rang et calcule le reste dû", () => {
    const releve = familyStatement({ period: null, children: enfants, adjustments: [], rules: [regle10, regle15] });
    const parId = new Map(releve.children.map((ligne) => [ligne.studentId, ligne]));
    expect(parId.get(1)?.discountCents).toBe(0);
    expect(parId.get(2)?.discountCents).toBe(1200);
    expect(parId.get(3)?.discountCents).toBe(1800);
    expect(releve.totals.dueBeforeDiscountCents).toBe(36000);
    expect(releve.totals.discountCents).toBe(3000);
    expect(releve.totals.netDueCents).toBe(33000);
    expect(releve.totals.paidCents).toBe(12000);
    expect(releve.totals.outstandingCents).toBe(21000);
  });

  it("déduit les gestes de la famille du net à payer", () => {
    const releve = familyStatement({
      period: "2026-11",
      children: enfants,
      adjustments: [{ id: 1, kind: "allocation", label: "Allocation de novembre", amountCents: 5000, period: "2026-11", status: "active" }],
      rules: [regle10, regle15],
    });
    expect(releve.totals.adjustmentsCents).toBe(5000);
    expect(releve.totals.outstandingCents).toBe(16000);
  });

  it("n'applique pas un geste d'un autre mois", () => {
    const releve = familyStatement({
      period: "2026-12",
      children: enfants,
      adjustments: [
        { id: 1, kind: "allocation", label: "Novembre", amountCents: 5000, period: "2026-11", status: "active" },
        { id: 2, kind: "credit", label: "Reporté", amountCents: 1000, period: null, status: "active" },
        { id: 3, kind: "allocation", label: "Annulé", amountCents: 9000, period: "2026-12", status: "void" },
      ],
      rules: [regle10, regle15],
    });
    expect(releve.totals.adjustmentsCents).toBe(1000);
    expect(releve.adjustments.map((geste) => geste.id)).toEqual([2]);
  });

  it("transforme un trop-perçu en crédit, jamais en perte", () => {
    const releve = familyStatement({
      period: "2026-11",
      children: [{ id: 9, name: "Sami", admissionNo: "A9", dueCents: 1000, paidCents: 1500 }],
      adjustments: [],
      rules: [],
    });
    expect(releve.totals.outstandingCents).toBe(0);
    expect(releve.totals.creditCents).toBe(500);
    expect(releve.notices.join(" ")).toContain("crédit reporté");
  });

  it("avertit quand plusieurs enfants n'ont aucune remise configurée", () => {
    const releve = familyStatement({ period: null, children: enfants, adjustments: [], rules: [] });
    expect(releve.notices.join(" ")).toContain("Aucune règle de remise fratrie");
  });

  it("exporte un relevé lisible par une famille", () => {
    const releve = familyStatement({ period: "2026-11", children: enfants, adjustments: [], rules: [regle10] });
    const lignes = statementCsvRows("Famille Haddad", "FAM-0001", releve);
    const plat = lignes.map((ligne) => ligne.join(" | ")).join("\n");
    expect(plat).toContain("FAM-0001");
    expect(plat).toContain("Youssef Haddad");
    expect(plat).toContain("Reste dû");
  });
});

describe("la fusion de deux familles", () => {
  const cible: MergeFamily = {
    id: 10, code: "FAM-0010", name: "Famille Haddad",
    guardians: [{ id: 1, name: "Samir Haddad", phone: "514 555 0142", email: null, isPrimary: true, userId: 4, verified: true }],
    studentIds: [1, 2],
  };
  const source: MergeFamily = {
    id: 11, code: "FAM-0011", name: "Famille Karim",
    guardians: [
      { id: 5, name: "Samir Haddad", phone: "514-555-0142", email: null, isPrimary: false, userId: null, verified: false },
      { id: 6, name: "Laila Karim", phone: "514 555 0199", email: "laila@exemple.ca", isPrimary: true, userId: null, verified: false },
    ],
    studentIds: [3],
  };

  it("fusionne un tuteur déjà connu au lieu de le dupliquer", () => {
    const plan = planFamilyMerge(source, cible);
    expect(plan.ok).toBe(true);
    expect(plan.mergedGuardians).toBe(1);
    expect(plan.movedGuardians).toBe(1);
    expect(plan.movedStudents).toBe(1);
    expect(plan.keptCode).toBe("FAM-0010");
  });

  it("avertit quand les deux familles avaient un contact principal", () => {
    const plan = planFamilyMerge(source, cible);
    expect(plan.warnings.join(" ")).toContain("contact principal");
    expect(plan.becomePrimary).toBe(0);
  });

  it("transfère le contact principal si la cible n'en a aucun", () => {
    const sansPrincipal = { ...cible, guardians: cible.guardians.map((tuteur) => ({ ...tuteur, isPrimary: false })) };
    expect(planFamilyMerge(source, sansPrincipal).becomePrimary).toBe(1);
  });

  it("refuse de fusionner une famille avec elle-même", () => {
    expect(planFamilyMerge(cible, cible).blocked).toBe("sameFamily");
    expect(planFamilyMerge(cible, cible).ok).toBe(false);
  });

  it("écrit une note qui dit ce qui a bougé", () => {
    const note = mergeNote(planFamilyMerge(source, cible), source);
    expect(note).toContain("Famille Karim");
    expect(note).toContain("FAM-0011");
    expect(note).toContain("1 enfant");
  });
});
