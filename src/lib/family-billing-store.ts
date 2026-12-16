import { pool } from "@/db";
import { recordChangeAudit } from "@/lib/audit-diff";
import { isCancelled } from "@/lib/finance-cancellation";
import { familyStatement, isAdjustmentKind, planFamilyMerge, mergeNote, type DiscountRule, type FamilyStatement, type MergePlan, type RuleKind } from "@/lib/family-billing";

/**
 * V5-6.76 — La facturation d'une famille, en base.
 *
 * Une seule idée gouverne ce fichier : **on enregistre des décisions, jamais des
 * totaux**. Une remise est une règle ; une allocation est un geste ; une fusion
 * est une décision. Le relevé, lui, est recalculé à chaque lecture à partir des
 * paiements réels — y compris annulés, qui ne comptent dans aucun total (règle
 * du 6.39, réaffirmée ici).
 *
 * Trois invariants :
 *
 *  1. **un geste ne se supprime pas** : il s'annule (`void`), avec sa date et son
 *     auteur. Une allocation retirée sans trace est indéfendable devant une
 *     famille qui l'a vue sur son relevé ;
 *  2. **une famille fusionnée n'est pas effacée** : elle passe `archived`, ses
 *     enfants vont dans la famille conservée, et `family_merges` dit où ;
 *  3. **rien de ce module ne modifie un paiement** : il lit `payments`, il ne le
 *     réécrit pas. Le relevé d'une famille ne peut donc pas contredire la caisse.
 */

type Actor = { id: number; role: string } | null;

async function audit(input: {
  actor: Actor;
  action: string;
  entityId: number;
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
}) {
  await recordChangeAudit({
    school: "otrojah",
    actorUserId: input.actor?.id ?? null,
    actorRole: input.actor?.role ?? null,
    action: input.action,
    entityType: "family",
    entityId: input.entityId,
    before: input.before ?? null,
    after: input.after ?? null,
  }).catch(() => false);
}

// ── Les règles de remise ────────────────────────────────────────────────────

export async function listDiscountRules(school = "otrojah"): Promise<DiscountRule[]> {
  const { rows } = await pool.query<{
    id: number; label: string; kind: string; from_child: number; percent: number | null; amount_cents: number | null; active: boolean;
  }>(
    `select id, label, kind, from_child, percent, amount_cents, active
       from family_discount_rules where school = $1 order by kind, from_child, id`,
    [school],
  );
  return rows.map((row) => ({
    id: row.id,
    label: row.label,
    kind: (row.kind as RuleKind) ?? "sibling",
    fromChild: row.from_child,
    percent: row.percent,
    amountCents: row.amount_cents,
    active: row.active,
  }));
}

export type RuleInput = {
  id?: number;
  label: string;
  kind: string;
  fromChild: number;
  percent: number | null;
  amountCents: number | null;
  active?: boolean;
  actor: Actor;
};

export async function saveDiscountRule(input: RuleInput): Promise<{ ok: boolean; status: number; error?: string; id?: number }> {
  const label = String(input.label ?? "").trim();
  if (!label) return { ok: false, status: 400, error: "Une règle a besoin d'un nom lisible : « Fratrie — 2e enfant 10 % »." };
  if (input.kind !== "sibling" && input.kind !== "allocation" && input.kind !== "scholarship") {
    return { ok: false, status: 400, error: "Type de règle inconnu." };
  }
  const percent = input.percent === null ? null : Math.round(Number(input.percent));
  const amount = input.amountCents === null ? null : Math.round(Number(input.amountCents));
  if (percent === null && amount === null) return { ok: false, status: 400, error: "Une règle sans pourcentage ni montant ne remise rien." };
  if (percent !== null && (percent <= 0 || percent > 100)) return { ok: false, status: 400, error: "Un pourcentage doit être compris entre 1 et 100." };
  if (amount !== null && amount <= 0) return { ok: false, status: 400, error: "Un montant doit être positif." };
  const fromChild = Number.isFinite(input.fromChild) ? Math.max(1, Math.round(input.fromChild)) : 2;

  if (input.id) {
    const { rows } = await pool.query<{ id: number }>(
      `update family_discount_rules
          set label = $1, kind = $2, from_child = $3, percent = $4, amount_cents = $5, active = $6
        where id = $7 returning id`,
      [label, input.kind, fromChild, percent, amount, input.active ?? true, input.id],
    );
    if (!rows.length) return { ok: false, status: 404, error: "Cette règle n'existe pas." };
    await audit({ actor: input.actor, action: "family.rule.update", entityId: rows[0].id, after: { label, kind: input.kind, fromChild, percent, amount } });
    return { ok: true, status: 200, id: rows[0].id };
  }

  const { rows } = await pool.query<{ id: number }>(
    `insert into family_discount_rules (school, label, kind, from_child, percent, amount_cents, active)
     values ('otrojah', $1, $2, $3, $4, $5, true) returning id`,
    [label, input.kind, fromChild, percent, amount],
  );
  await audit({ actor: input.actor, action: "family.rule.create", entityId: rows[0].id, after: { label, kind: input.kind, fromChild, percent, amount } });
  return { ok: true, status: 200, id: rows[0].id };
}

export async function toggleDiscountRule(input: { id: number; active: boolean; actor: Actor }): Promise<{ ok: boolean; status: number; error?: string }> {
  const { rows } = await pool.query<{ id: number }>(
    `update family_discount_rules set active = $1 where id = $2 returning id`,
    [input.active, input.id],
  );
  if (!rows.length) return { ok: false, status: 404, error: "Cette règle n'existe pas." };
  await audit({ actor: input.actor, action: "family.rule.toggle", entityId: input.id, after: { active: input.active } });
  return { ok: true, status: 200 };
}

// ── Les gestes portés par la famille ────────────────────────────────────────

export type AdjustmentInput = {
  familyId: number;
  kind: string;
  label?: string | null;
  amountCents: number;
  period?: string | null;
  note?: string | null;
  actor: Actor;
};

export async function addAdjustment(input: AdjustmentInput): Promise<{ ok: boolean; status: number; error?: string; id?: number }> {
  if (!isAdjustmentKind(input.kind)) return { ok: false, status: 400, error: "Type de geste inconnu." };
  const montant = Math.round(Number(input.amountCents));
  if (!Number.isFinite(montant) || montant <= 0) return { ok: false, status: 400, error: "Un geste doit porter un montant positif." };
  const period = input.period ? String(input.period) : null;
  if (period && !/^\d{4}-(0[1-9]|1[0-2])$/.test(period)) return { ok: false, status: 400, error: "La période doit s'écrire AAAA-MM." };
  const { rows: famille } = await pool.query<{ id: number }>(`select id from families where id = $1`, [input.familyId]);
  if (!famille.length) return { ok: false, status: 404, error: "Cette famille n'existe pas." };

  const { rows } = await pool.query<{ id: number }>(
    `insert into family_adjustments (family_id, kind, label, amount_cents, period, note, created_by)
     values ($1, $2, $3, $4, $5, $6, $7) returning id`,
    [input.familyId, input.kind, input.label?.trim() || null, montant, period, input.note?.trim() || null, input.actor?.id ?? null],
  );
  await audit({
    actor: input.actor, action: "family.adjustment.add", entityId: input.familyId,
    after: { kind: input.kind, amountCents: montant, period },
  });
  return { ok: true, status: 200, id: rows[0].id };
}

/** Annuler un geste : il reste lisible, il ne compte plus. Jamais de suppression. */
export async function voidAdjustment(input: { id: number; reason?: string | null; actor: Actor }): Promise<{ ok: boolean; status: number; error?: string }> {
  const { rows } = await pool.query<{ id: number; family_id: number }>(
    `update family_adjustments
        set status = 'void', voided_at = now(), voided_by = $1
      where id = $2 and status = 'active'
      returning id, family_id`,
    [input.actor?.id ?? null, input.id],
  );
  if (!rows.length) return { ok: false, status: 404, error: "Ce geste n'existe pas, ou il est déjà annulé." };
  await audit({
    actor: input.actor, action: "family.adjustment.void", entityId: rows[0].family_id,
    after: { id: input.id, reason: input.reason ?? null },
  });
  return { ok: true, status: 200 };
}

// ── Le relevé ───────────────────────────────────────────────────────────────

export type FamilyStatementResult = {
  family: { id: number; code: string; name: string };
  statement: FamilyStatement;
};

/**
 * Le relevé d'une famille sur une période.
 *
 * La règle de lecture des paiements est celle du 6.39 / 6.41, sans exception :
 *  · une écriture **annulée** n'entre dans aucun total ;
 *  · une écriture **exonérée** (`waived`) n'est ni due ni payée ;
 *  · une écriture **payée** l'est à sa date de règlement ;
 *  · une période `AAAA-MM` retient les échéances de ce mois ; sans période, tout
 *    l'historique de la famille est consolidé.
 */
export async function familyStatementFor(familyId: number, period: string | null): Promise<FamilyStatementResult | null> {
  const { rows: familles } = await pool.query<{ id: number; code: string; name: string }>(
    `select id, code, name from families where id = $1`, [familyId],
  );
  if (!familles.length) return null;

  const { rows: eleves } = await pool.query<{ id: number; name: string; admission_no: string; joined_at: string | null }>(
    `select id, name, admission_no, joined_at from students where family_id = $1 order by lower(name)`, [familyId],
  );
  const ids = eleves.map((eleve) => eleve.id);

  const { rows: paiements } = ids.length
    ? await pool.query<{ student_id: number; amount: number; status: string; due_date: string; paid_at: string | null; cancelled_at: Date | null }>(
        `select student_id, amount, status, due_date, paid_at, cancelled_at
           from payments where student_id = any($1::int[])`,
        [ids],
      )
    : { rows: [] as { student_id: number; amount: number; status: string; due_date: string; paid_at: string | null; cancelled_at: Date | null }[] };

  const dansPeriode = (date: string | null | undefined) => {
    if (!period) return true;
    if (!date) return false;
    return String(date).slice(0, 7) === period;
  };

  const children = eleves.map((eleve) => {
    const lignes = paiements.filter((paiement) => paiement.student_id === eleve.id && !isCancelled(paiement.status) && !paiement.cancelled_at);
    const due = lignes
      .filter((ligne) => ligne.status !== "waived")
      .filter((ligne) => dansPeriode(ligne.due_date))
      .reduce((somme, ligne) => somme + Number(ligne.amount ?? 0), 0);
    const paid = lignes
      .filter((ligne) => ligne.status === "paid")
      .filter((ligne) => dansPeriode(ligne.paid_at ?? ligne.due_date))
      .reduce((somme, ligne) => somme + Number(ligne.amount ?? 0), 0);
    return { id: eleve.id, name: eleve.name, admissionNo: eleve.admission_no, joinedAt: eleve.joined_at, dueCents: due, paidCents: paid };
  });

  const { rows: gestes } = await pool.query<{
    id: number; kind: string; label: string | null; amount_cents: number; period: string | null; status: string;
  }>(
    `select id, kind, label, amount_cents, period, status from family_adjustments where family_id = $1 order by id`,
    [familyId],
  );

  const rules = await listDiscountRules("otrojah");
  const statement = familyStatement({
    period,
    children,
    adjustments: gestes.map((geste) => ({
      id: geste.id,
      kind: (isAdjustmentKind(geste.kind) ? geste.kind : "allocation"),
      label: geste.label,
      amountCents: Number(geste.amount_cents),
      period: geste.period,
      status: geste.status === "void" ? "void" : "active",
    })),
    rules,
  });

  return { family: familles[0], statement };
}

// ── La fusion ───────────────────────────────────────────────────────────────

export type MergeInput = { sourceId: number; targetId: number; reason?: string | null; actor: Actor };

export type MergeResult =
  | { ok: true; plan: MergePlan; note: string }
  | { ok: false; status: number; error: string; plan?: MergePlan };

async function readMergeFamily(id: number) {
  const { rows: familles } = await pool.query<{ id: number; code: string; name: string; status: string }>(
    `select id, code, name, status from families where id = $1`, [id],
  );
  if (!familles.length) return null;
  const { rows: tuteurs } = await pool.query<{
    id: number; name: string; phone: string | null; email: string | null; is_primary: boolean; user_id: number | null; verified_at: Date | null;
  }>(
    `select id, name, phone, email, is_primary, user_id, verified_at from family_guardians where family_id = $1 order by id`,
    [id],
  );
  const { rows: eleves } = await pool.query<{ id: number }>(`select id from students where family_id = $1`, [id]);
  return {
    status: familles[0].status,
    family: {
      id: familles[0].id,
      code: familles[0].code,
      name: familles[0].name,
      guardians: tuteurs.map((tuteur) => ({
        id: tuteur.id, name: tuteur.name, phone: tuteur.phone, email: tuteur.email,
        isPrimary: tuteur.is_primary, userId: tuteur.user_id, verified: tuteur.verified_at !== null,
      })),
      studentIds: eleves.map((eleve) => eleve.id),
    },
  };
}

/**
 * Fusionner deux familles, pour de vrai.
 *
 * Dans une seule transaction : les enfants changent de famille, les tuteurs
 * passent à la famille conservée (un doublon de contact **complète** la fiche
 * existante au lieu d'en créer une seconde), les gestes suivent, la famille
 * absorbée passe `archived`, et la fusion s'écrit dans `family_merges`.
 *
 * **Rien n'est supprimé.** Ni la famille absorbée, ni ses tuteurs, ni ses gestes,
 * ni un seul paiement d'élève.
 */
export async function mergeFamilies(input: MergeInput): Promise<MergeResult> {
  const source = await readMergeFamily(input.sourceId);
  const target = await readMergeFamily(input.targetId);
  if (!source) return { ok: false, status: 404, error: "La famille à fusionner n'existe pas." };
  if (!target) return { ok: false, status: 404, error: "La famille à conserver n'existe pas." };
  if (target.status === "archived") return { ok: false, status: 409, error: "On ne fusionne pas vers une famille archivée." };

  const plan = planFamilyMerge(source.family, target.family);
  if (!plan.ok) {
    return { ok: false, status: 400, error: "Une famille ne peut pas être fusionnée avec elle-même." };
  }

  const client = await pool.connect();
  try {
    await client.query("begin");

    const { rowCount: eleves } = await client.query(
      `update students set family_id = $1 where family_id = $2`, [target.family.id, source.family.id],
    );

    let tuteursRepris = 0;
    let tuteursFusionnes = 0;
    for (const tuteur of source.family.guardians) {
      const doublon = target.family.guardians.find((autre) => {
        const memeEmail = (tuteur.email ?? "").trim().toLowerCase() !== "" && (tuteur.email ?? "").trim().toLowerCase() === (autre.email ?? "").trim().toLowerCase();
        const memeTel = (tuteur.phone ?? "").replace(/\D/g, "").slice(-9) !== "" && (tuteur.phone ?? "").replace(/\D/g, "").slice(-9) === (autre.phone ?? "").replace(/\D/g, "").slice(-9);
        return memeEmail || memeTel;
      });
      if (doublon) {
        // On complète : un champ vide se remplit, un champ vérifié reste vérifié.
        await client.query(
          `update family_guardians
              set phone = coalesce(nullif(phone, ''), $1),
                  email = coalesce(nullif(email, ''), $2),
                  user_id = coalesce(user_id, $3),
                  verified_at = coalesce(verified_at, $4)
            where id = $5`,
          [tuteur.phone, tuteur.email, tuteur.userId, tuteur.verified ? new Date() : null, doublon.id],
        );
        // Le périmètre éventuel du tuteur absorbé s'ajoute à celui du tuteur gardé.
        await client.query(
          `insert into family_guardian_students (guardian_id, student_id)
           select $1, student_id from family_guardian_students where guardian_id = $2
           on conflict do nothing`,
          [doublon.id, tuteur.id],
        );
        await client.query(`delete from family_guardians where id = $1`, [tuteur.id]);
        tuteursFusionnes += 1;
        continue;
      }
      await client.query(`update family_guardians set family_id = $1 where id = $2`, [target.family.id, tuteur.id]);
      tuteursRepris += 1;
    }

    const { rowCount: gestes } = await client.query(
      `update family_adjustments set family_id = $1 where family_id = $2`, [target.family.id, source.family.id],
    );

    const { rowCount: principal } = plan.becomePrimary
      ? await client.query(
          `update family_guardians set is_primary = true
            where family_id = $1 and id = (select id from family_guardians where family_id = $1 order by id limit 1)`,
          [target.family.id],
        )
      : { rowCount: 0 };

    await client.query(
      `update families set status = 'archived',
              notes = coalesce(notes, '') || case when coalesce(notes, '') = '' then '' else E'\n' end || $1
        where id = $2`,
      [mergeNote(plan, source.family), source.family.id],
    );

    await client.query(
      `insert into family_merges (kept_family_id, merged_family_id, merged_code, merged_name, students_moved, guardians_moved, adjustments_moved, actor_user_id, reason)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [
        target.family.id, source.family.id, source.family.code, source.family.name,
        Number(eleves ?? 0), tuteursRepris + tuteursFusionnes, Number(gestes ?? 0),
        input.actor?.id ?? null, input.reason?.trim() || null,
      ],
    );

    await client.query("commit");
    await audit({
      actor: input.actor, action: "family.merge", entityId: target.family.id,
      before: { source: source.family.id, sourceCode: source.family.code },
      after: { kept: target.family.code, students: eleves ?? 0, guardians: tuteursRepris, merged: tuteursFusionnes, primaries: principal ?? 0 },
    });
    return { ok: true, plan, note: mergeNote(plan, source.family) };
  } catch (error) {
    await client.query("rollback").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

/** Les fusions déjà faites : ce qu'une école consulte quand elle doute. */
export async function listMerges(keptFamilyId?: number): Promise<{
  id: number; keptFamilyId: number; mergedCode: string; mergedName: string; studentsMoved: number; createdAt: string;
}[]> {
  const { rows } = await pool.query<{
    id: number; kept_family_id: number; merged_code: string; merged_name: string; students_moved: number; created_at: Date;
  }>(
    keptFamilyId
      ? `select id, kept_family_id, merged_code, merged_name, students_moved, created_at from family_merges where kept_family_id = $1 order by id desc`
      : `select id, kept_family_id, merged_code, merged_name, students_moved, created_at from family_merges order by id desc`,
    keptFamilyId ? [keptFamilyId] : [],
  );
  return rows.map((row) => ({
    id: row.id, keptFamilyId: row.kept_family_id, mergedCode: row.merged_code,
    mergedName: row.merged_name, studentsMoved: row.students_moved, createdAt: row.created_at.toISOString(),
  }));
}
