import { emailKey } from "@/lib/identity";
import { phoneKey } from "@/lib/families";

/**
 * V5-6.76 — Facturer une famille : les règles, sans base de données.
 *
 * Trois calculs, et une décision de fond.
 *
 * **Les trois calculs**
 *  1. **remise fratrie** — le 2e enfant paie moins, le 3e moins encore, selon des
 *     règles que l'école écrit elle-même ;
 *  2. **relevé consolidé** — ce que la famille doit, ce qu'elle a payé, ce qu'elle
 *     doit encore, ses remises et ses gestes (allocations, bourses, crédits) ;
 *  3. **crédit reporté** — un geste qui dépasse la dette ne disparaît pas : il
 *     devient un crédit pour le mois suivant, et le relevé le dit.
 *
 * **La décision de fond**
 *  Le relevé n'est **jamais stocké**. Il se recalcule à chaque lecture à partir
 *  des paiements réels. Un relevé enregistré serait une seconde vérité, et la
 *  première fois qu'une écriture serait annulée, les deux se contrediraient. La
 *  seule chose qu'on enregistre, ce sont les **décisions** (règles, gestes,
 *  fusions) — jamais les totaux.
 */

export const ADJUSTMENT_KINDS = ["allocation", "credit", "scholarship", "sibling_discount"] as const;
export type AdjustmentKind = (typeof ADJUSTMENT_KINDS)[number];

export function isAdjustmentKind(value: unknown): value is AdjustmentKind {
  return typeof value === "string" && (ADJUSTMENT_KINDS as readonly string[]).includes(value);
}

export const RULE_KINDS = ["sibling", "allocation", "scholarship"] as const;
export type RuleKind = (typeof RULE_KINDS)[number];

export type DiscountRule = {
  id: number;
  label: string;
  kind: RuleKind;
  /** Rang à partir duquel la règle s'applique. */
  fromChild: number;
  percent: number | null;
  amountCents: number | null;
  active: boolean;
};

export type StatementChild = {
  id: number;
  name: string;
  admissionNo: string;
  /** Scolarité due sur la période (centimes), avant remise. */
  dueCents: number;
  paidCents: number;
};

export type FamilyAdjustmentLine = {
  id: number;
  kind: AdjustmentKind;
  label: string | null;
  amountCents: number;
  period: string | null;
  status: "active" | "void";
};

export type ChildStatementLine = {
  studentId: number;
  name: string;
  admissionNo: string;
  /** Rang de l'enfant dans la famille, pour la remise fratrie. */
  rank: number;
  dueCents: number;
  paidCents: number;
  discountCents: number;
  /** Ce que l'enfant doit encore, remises et gestes déduits. */
  outstandingCents: number;
  appliedRules: string[];
};

export type FamilyStatement = {
  period: string | null;
  children: ChildStatementLine[];
  adjustments: { id: number; kind: AdjustmentKind; label: string; amountCents: number }[];
  totals: {
    /** Scolarité due avant remise. */
    dueBeforeDiscountCents: number;
    discountCents: number;
    adjustmentsCents: number;
    /** Dû net après remises et gestes. */
    netDueCents: number;
    paidCents: number;
    outstandingCents: number;
    /** Ce qui reste après paiement : crédit reporté sur la période suivante. */
    creditCents: number;
  };
  notices: string[];
};

/**
 * L'ordre des enfants dans une famille — et donc qui bénéficie de la remise.
 *
 * Il est **déterministe** et se lit à voix haute : date d'inscription la plus
 * ancienne d'abord, puis numéro d'admission. Deux frères inscrits le même jour
 * sont donc classés par leur numéro, pas par l'ordre d'affichage de l'écran.
 * Changer cet ordre changerait qui paie moins : c'est pour cela qu'il est écrit.
 */
export function siblingRanks(children: readonly { id: number; admissionNo: string; joinedAt?: string | null }[]): Map<number, number> {
  const ordonnes = [...children].sort((a, b) => {
    const dateA = a.joinedAt ?? "";
    const dateB = b.joinedAt ?? "";
    if (dateA !== dateB) return dateA < dateB ? -1 : 1;
    return a.admissionNo.localeCompare(b.admissionNo);
  });
  const rangs = new Map<number, number>();
  ordonnes.forEach((enfant, index) => rangs.set(enfant.id, index + 1));
  return rangs;
}

/** La règle applicable à un rang : la plus spécifique (le plus grand `from_child`). */
export function ruleForRank(rules: readonly DiscountRule[], rank: number): DiscountRule | null {
  const applicables = rules
    .filter((regle) => regle.active && regle.kind === "sibling" && regle.fromChild <= rank)
    .sort((a, b) => b.fromChild - a.fromChild || b.id - a.id);
  return applicables[0] ?? null;
}

/** La remise d'un enfant, plafonnée à ce qu'il doit réellement. */
export function discountFor(baseCents: number, rule: DiscountRule | null): number {
  if (!rule || baseCents <= 0) return 0;
  const montant = rule.percent !== null
    ? Math.round((baseCents * rule.percent) / 100)
    : rule.amountCents ?? 0;
  return Math.max(0, Math.min(baseCents, montant));
}

export type StatementInput = {
  period: string | null;
  children: readonly (StatementChild & { joinedAt?: string | null })[];
  adjustments: readonly FamilyAdjustmentLine[];
  rules: readonly DiscountRule[];
  /** Gestes déjà consommés par une période précédente (crédit reporté). */
  carriedCreditCents?: number;
};

/**
 * Le relevé d'une famille.
 *
 * L'ordre des déductions est celui qu'une école applique au comptoir :
 *   scolarité due → **remise fratrie** → **gestes de la famille** (allocation,
 *   bourse, crédit) → paiements → reste dû. Un geste ne peut pas rendre le dû
 *   négatif : ce qui dépasse devient un **crédit**, affiché et reportable.
 */
export function familyStatement(input: StatementInput): FamilyStatement {
  const rangs = siblingRanks(input.children);
  const notices: string[] = [];

  const children: ChildStatementLine[] = input.children.map((enfant) => {
    const rank = rangs.get(enfant.id) ?? 1;
    const rule = ruleForRank(input.rules, rank);
    const discount = discountFor(enfant.dueCents, rule);
    return {
      studentId: enfant.id,
      name: enfant.name,
      admissionNo: enfant.admissionNo,
      rank,
      dueCents: enfant.dueCents,
      paidCents: enfant.paidCents,
      discountCents: discount,
      outstandingCents: Math.max(0, enfant.dueCents - discount - enfant.paidCents),
      appliedRules: rule ? [rule.label] : [],
    };
  });

  const dueBeforeDiscountCents = children.reduce((somme, ligne) => somme + ligne.dueCents, 0);
  const discountCents = children.reduce((somme, ligne) => somme + ligne.discountCents, 0);
  const paidCents = children.reduce((somme, ligne) => somme + ligne.paidCents, 0);

  const period = input.period;
  const gestes = input.adjustments
    .filter((geste) => geste.status === "active")
    .filter((geste) => geste.period === null || period === null || geste.period === period)
    .map((geste) => ({
      id: geste.id,
      kind: geste.kind,
      label: geste.label ?? geste.kind,
      amountCents: geste.amountCents,
    }));
  const adjustmentsCents = gestes.reduce((somme, geste) => somme + geste.amountCents, 0) + Math.max(0, input.carriedCreditCents ?? 0);

  const netDueCents = Math.max(0, dueBeforeDiscountCents - discountCents);
  const reste = netDueCents - paidCents - adjustmentsCents;
  const outstandingCents = Math.max(0, reste);
  const creditCents = Math.max(0, -reste);

  if (children.length > 1 && !input.rules.some((regle) => regle.active && regle.kind === "sibling")) {
    notices.push("Aucune règle de remise fratrie n'est configurée : chaque enfant paie plein tarif.");
  }
  if (children.some((enfant) => enfant.dueCents === 0)) {
    notices.push("Un enfant n'a aucune scolarité sur cette période : sa remise ne peut pas s'appliquer.");
  }
  if (creditCents > 0) {
    notices.push("La famille a payé plus que dû : le surplus est un crédit reporté, jamais une perte.");
  }
  if (period === null && input.adjustments.some((geste) => geste.period !== null && geste.status === "active")) {
    notices.push("Le relevé couvre toute l'année : les gestes d'un mois précis y sont tous inclus.");
  }

  return {
    period,
    children,
    adjustments: gestes,
    totals: {
      dueBeforeDiscountCents,
      discountCents,
      adjustmentsCents,
      netDueCents,
      paidCents,
      outstandingCents,
      creditCents,
    },
    notices,
  };
}

/** Les lignes d'export d'un relevé : ce qu'une famille reçoit, en clair. */
export function statementCsvRows(familyName: string, code: string, statement: FamilyStatement): string[][] {
  const lignes: string[][] = [
    ["Famille", familyName, code],
    ["Période", statement.period ?? "année"],
    [],
    ["Enfant", "N° admission", "Rang", "Scolarité", "Remise", "Payé", "Reste dû"],
  ];
  for (const enfant of statement.children) {
    lignes.push([
      enfant.name,
      enfant.admissionNo,
      String(enfant.rank),
      euros(enfant.dueCents),
      euros(enfant.discountCents),
      euros(enfant.paidCents),
      euros(enfant.outstandingCents),
    ]);
  }
  lignes.push([], ["Gestes de la famille", "Type", "Montant"]);
  for (const geste of statement.adjustments) {
    lignes.push([geste.label, geste.kind, euros(geste.amountCents)]);
  }
  lignes.push(
    [],
    ["Scolarité due", euros(statement.totals.dueBeforeDiscountCents)],
    ["Remises fratrie", euros(statement.totals.discountCents)],
    ["Gestes (allocations, crédits)", euros(statement.totals.adjustmentsCents)],
    ["Payé", euros(statement.totals.paidCents)],
    ["Reste dû", euros(statement.totals.outstandingCents)],
    ["Crédit reporté", euros(statement.totals.creditCents)],
  );
  for (const notice of statement.notices) lignes.push([], [notice]);
  return lignes;
}

function euros(cents: number): string {
  return (cents / 100).toFixed(2);
}

// ── La fusion de deux familles ───────────────────────────────────────────────

export type MergeFamily = {
  id: number;
  code: string;
  name: string;
  guardians: readonly { id: number; name: string; phone: string | null; email: string | null; isPrimary: boolean; userId: number | null; verified: boolean }[];
  studentIds: readonly number[];
};

export type MergePlan = {
  ok: boolean;
  /** Pourquoi la fusion est refusée, quand elle l'est. */
  blocked: "sameFamily" | "sourceMissing" | "targetMissing" | "targetArchived" | null;
  keptCode: string;
  movedStudents: number;
  /** Tuteurs déplacés ; les doublons de contact sont fusionnés, pas dupliqués. */
  movedGuardians: number;
  mergedGuardians: number;
  becomePrimary: number;
  warnings: string[];
};

/**
 * Ce que la fusion va faire — avant de la faire.
 *
 * Le principe : **on garde la famille cible** (celle vers laquelle on fusionne),
 * avec son code et son nom ; la famille absorbée passe `archived` et **n'est pas
 * supprimée**. Ses enfants et ses tuteurs la rejoignent.
 *
 * Un tuteur déjà connu dans la cible (même adresse ou même téléphone) est
 * **fusionné** : on complète la fiche existante au lieu d'afficher deux fois la
 * même personne. Un tuteur non vérifié dans la source ne fait pas perdre la
 * vérification acquise dans la cible — la vérification la plus forte gagne.
 */
export function planFamilyMerge(source: MergeFamily, target: MergeFamily): MergePlan {
  const base: MergePlan = {
    ok: false, blocked: null, keptCode: target.code,
    movedStudents: 0, movedGuardians: 0, mergedGuardians: 0, becomePrimary: 0, warnings: [],
  };
  if (source.id === target.id) return { ...base, blocked: "sameFamily" };

  const warnings: string[] = [];
  const dejaLa = new Set(target.studentIds);
  const movedStudents = source.studentIds.filter((id) => !dejaLa.has(id)).length;
  if (source.studentIds.some((id) => dejaLa.has(id))) {
    warnings.push("Un enfant figurait déjà dans les deux familles : il n'est compté qu'une fois.");
  }

  let mergedGuardians = 0;
  let movedGuardians = 0;
  for (const tuteur of source.guardians) {
    const doublon = target.guardians.find((autre) => sameContact(tuteur, autre));
    if (doublon) mergedGuardians += 1;
    else movedGuardians += 1;
  }

  const cibleAPrincipal = target.guardians.some((tuteur) => tuteur.isPrimary);
  const sourceAPrincipal = source.guardians.some((tuteur) => tuteur.isPrimary);
  const becomePrimary = !cibleAPrincipal && sourceAPrincipal ? 1 : 0;
  if (!cibleAPrincipal && !sourceAPrincipal) {
    warnings.push("Aucune des deux familles n'a de contact principal : la famille fusionnée n'en aura pas non plus.");
  }
  if (cibleAPrincipal && sourceAPrincipal) {
    warnings.push("Les deux familles avaient un contact principal : celui de la famille conservée reste principal.");
  }
  if (!target.studentIds.length) {
    warnings.push("La famille conservée n'avait aucun enfant : vérifiez que la fusion ne renverse pas le sens.");
  }
  if (source.code && target.code && source.code !== target.code) {
    warnings.push(`Le code ${source.code} disparaît ; la famille garde ${target.code}.`);
  }

  return {
    ok: true, blocked: null, keptCode: target.code,
    movedStudents, movedGuardians, mergedGuardians, becomePrimary, warnings,
  };
}

function sameContact(a: { phone: string | null; email: string | null; name: string }, b: { phone: string | null; email: string | null; name: string }): boolean {
  const emailA = emailKey(a.email ?? "");
  const emailB = emailKey(b.email ?? "");
  if (emailA && emailA === emailB) return true;
  const phoneA = phoneKey(a.phone);
  const phoneB = phoneKey(b.phone);
  if (phoneA && phoneA === phoneB) return true;
  return false;
}

/** Le journal de la fusion, tel qu'il sera écrit dans le dossier de la famille. */
export function mergeNote(plan: MergePlan, source: MergeFamily): string {
  return `Fusion avec ${source.name} (${source.code}) : ${plan.movedStudents} enfant(s) déplacé(s), ${plan.movedGuardians} tuteur(s) repris, ${plan.mergedGuardians} tuteur(s) déjà connu(s) fusionné(s).`;
}
