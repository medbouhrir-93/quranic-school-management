import { pool } from "@/db";
import { recordChangeAudit } from "@/lib/audit-diff";
import {
  detectDuplicate,
  familyCode,
  familySummary,
  importSummary,
  normalizePhone,
  isGuardianRole,
  planFamilyImport,
  type DuplicateHit,
  type FamilyImportPlan,
  type FamilyRow,
  type GuardianRole,
  type KnownContact,
} from "@/lib/families";

/**
 * V5-6.75 — Les familles, en base.
 *
 * Sept opérations, et rien de plus : lister, connaître les contacts déjà pris,
 * créer, ajouter un tuteur, confier un enfant à un tuteur (ou toute la
 * famille), rattacher un enfant, lier un compte Ahl Al-Quran, importer.
 *
 * Trois invariants :
 *
 *  1. **Rien ne se perd.** Archiver une famille ne supprime ni les enfants ni
 *     les historiques ; retirer un enfant de la famille ne touche pas à
 *     `students.parent_id`, qui reste ce qui fait marcher les écrans d'avant.
 *  2. **Un ajout de tuteur avertit, il ne bloque pas.** Un numéro déjà connu
 *     dans une autre famille rend un avertissement ; c'est la direction qui
 *     décide, parce que deux frères peuvent partager le téléphone de leur mère.
 *  3. **Chaque geste s'écrit au journal**, comme pour les comptes du 6.74.
 */

export type GuardianRow = {
  id: number;
  name: string;
  role: GuardianRole;
  phone: string | null;
  email: string | null;
  userId: number | null;
  aqUserId: number | null;
  isPrimary: boolean;
  verified: boolean;
  /** Enfants explicitement confiés à ce tuteur ; vide = toute la famille. */
  studentIds: number[];
};

export type FamilyStudentRow = {
  id: number;
  name: string;
  admissionNo: string;
  level: string;
  status: string;
};

export type FamilyRowView = {
  id: number;
  code: string;
  name: string;
  status: string;
  phone: string | null;
  email: string | null;
  notes: string | null;
  guardians: GuardianRow[];
  students: FamilyStudentRow[];
  summary: ReturnType<typeof familySummary>;
  /** Comptes Ahl Al-Quran liés : la famille existe des deux côtés. */
  aqLinks: number;
};

type Actor = { id: number; role: string } | null;

async function audit(input: {
  actor: Actor;
  action: "family.create" | "family.guardian.add" | "family.guardian.scope" | "family.student.link" | "family.student.unlink" | "family.guardian.aq" | "family.import";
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

/** Les familles d'une école, avec enfants, tuteurs et ce qui manque. */
export async function listFamilies(school = "otrojah"): Promise<FamilyRowView[]> {
  const { rows: familles } = await pool.query<{
    id: number; code: string; name: string; status: string; phone: string | null; email: string | null; notes: string | null;
  }>(
    `select id, code, name, status, phone, email, notes from families where school = $1 order by lower(name)`,
    [school],
  );
  if (!familles.length) return [];

  const ids = familles.map((famille) => famille.id);
  const { rows: tuteurs } = await pool.query<{
    id: number; family_id: number; name: string; role: string; phone: string | null; email: string | null;
    user_id: number | null; aq_user_id: number | null; is_primary: boolean; verified_at: Date | null;
  }>(
    `select id, family_id, name, role, phone, email, user_id, aq_user_id, is_primary, verified_at
       from family_guardians where family_id = any($1::int[]) order by is_primary desc, lower(name)`,
    [ids],
  );
  const tuteurIds = tuteurs.map((tuteur) => tuteur.id);
  const { rows: perimetres } = tuteurIds.length
    ? await pool.query<{ guardian_id: number; student_id: number }>(
        `select guardian_id, student_id from family_guardian_students where guardian_id = any($1::int[])`,
        [tuteurIds],
      )
    : { rows: [] as { guardian_id: number; student_id: number }[] };

  const { rows: eleves } = await pool.query<{ id: number; family_id: number; name: string; admission_no: string; level: string; status: string }>(
    `select id, family_id, name, admission_no, level, status from students
      where family_id = any($1::int[]) order by lower(name)`,
    [ids],
  );

  return familles.map((famille) => {
    const guardians: GuardianRow[] = tuteurs
      .filter((tuteur) => tuteur.family_id === famille.id)
      .map((tuteur) => ({
        id: tuteur.id,
        name: tuteur.name,
        role: isGuardianRole(tuteur.role) ? tuteur.role : "guardian",
        phone: tuteur.phone,
        email: tuteur.email,
        userId: tuteur.user_id,
        aqUserId: tuteur.aq_user_id,
        isPrimary: tuteur.is_primary,
        verified: tuteur.verified_at !== null,
        studentIds: perimetres.filter((ligne) => ligne.guardian_id === tuteur.id).map((ligne) => ligne.student_id),
      }));
    const students: FamilyStudentRow[] = eleves
      .filter((eleve) => eleve.family_id === famille.id)
      .map((eleve) => ({ id: eleve.id, name: eleve.name, admissionNo: eleve.admission_no, level: eleve.level, status: eleve.status }));
    const summary = familySummary({
      name: famille.name,
      code: famille.code,
      guardians: guardians.map((guardian) => ({ name: guardian.name, phone: guardian.phone, email: guardian.email, role: guardian.role, isPrimary: guardian.isPrimary })),
      studentIds: students.map((student) => student.id),
    });
    return {
      id: famille.id,
      code: famille.code,
      name: famille.name,
      status: famille.status,
      phone: famille.phone,
      email: famille.email,
      notes: famille.notes,
      guardians,
      students,
      summary,
      aqLinks: guardians.filter((guardian) => guardian.aqUserId !== null).length,
    };
  });
}

/** Les contacts déjà pris dans l'école : ce à quoi un nouveau tuteur est comparé. */
export async function knownContacts(school = "otrojah"): Promise<KnownContact[]> {
  const { rows } = await pool.query<{
    family_id: number; family_name: string; guardian_name: string; phone: string | null; email: string | null;
  }>(
    `select f.id as family_id, f.name as family_name, g.name as guardian_name, g.phone, g.email
       from family_guardians g join families f on f.id = g.family_id
      where f.school = $1
      union all
      select f.id, f.name, '', f.phone, f.email
        from families f where f.school = $1 and (f.phone is not null or f.email is not null)`,
    [school],
  );
  return rows.map((row) => ({
    familyId: row.family_id,
    familyName: row.family_name,
    guardianName: row.guardian_name || null,
    phone: row.phone,
    email: row.email,
  }));
}

export type CreateFamilyInput = {
  name?: string;
  guardianName: string;
  role?: string;
  phone?: string | null;
  email?: string | null;
  studentIds?: number[];
  actor: Actor;
  /** Créer malgré un rapprochement signalé : la direction l'a vu et l'assume. */
  force?: boolean;
};

export type FamilyResult =
  | { ok: true; familyId: number; code: string; duplicate?: DuplicateHit }
  | { ok: false; status: number; error: string; duplicate?: DuplicateHit };

/** Le prochain code libre de l'école : `FAM-0007` quand six familles existent. */
async function nextCode(school: string): Promise<string> {
  const { rows } = await pool.query<{ n: string }>(`select count(*)::text as n from families where school = $1`, [school]);
  const n = Number(rows[0]?.n ?? 0) + 1;
  // Un code peut avoir été saisi à la main : on avance jusqu'à en trouver un libre.
  for (let essai = 0; essai < 500; essai += 1) {
    const code = familyCode(n + essai);
    const libre = await pool.query(`select 1 from families where school = $1 and lower(code) = lower($2) limit 1`, [school, code]);
    if (!libre.rowCount) return code;
  }
  return familyCode(n);
}

export async function createFamily(input: CreateFamilyInput): Promise<FamilyResult> {
  const guardianName = String(input.guardianName ?? "").trim();
  if (!guardianName) return { ok: false, status: 400, error: "Le nom d'un tuteur est nécessaire pour créer une famille." };
  const role: GuardianRole = isGuardianRole(input.role) ? input.role : "guardian";
  const phone = String(input.phone ?? "").trim();
  if (phone) {
    const verdict = normalizePhone(phone);
    if (!verdict.ok) return { ok: false, status: 400, error: "Ce numéro de téléphone est incomplet : il faut au moins huit chiffres." };
  }

  const contacts = await knownContacts("otrojah");
  const duplicate = detectDuplicate({ name: guardianName, phone, email: input.email ?? "" }, contacts);
  if (duplicate && duplicate.level === "strong" && !input.force) {
    return { ok: false, status: 409, error: `Ce contact est déjà celui de ${duplicate.familyName}. Rattachez le tuteur à cette famille.`, duplicate };
  }

  const name = String(input.name ?? "").trim() || `Famille ${guardianName.split(/\s+/).pop()}`;
  const code = await nextCode("otrojah");
  const client = await pool.connect();
  try {
    await client.query("begin");
    const { rows } = await client.query<{ id: number }>(
      `insert into families (school, name, code, phone, email) values ('otrojah', $1, $2, $3, $4) returning id`,
      [name, code, phone || null, String(input.email ?? "").trim() || null],
    );
    const familyId = rows[0].id;
    await client.query<{ id: number }>(
      `insert into family_guardians (family_id, name, role, phone, email, is_primary, verified_at)
       values ($1, $2, $3, $4, $5, true, now()) returning id`,
      [familyId, guardianName, role, phone || null, String(input.email ?? "").trim() || null],
    );
    for (const studentId of input.studentIds ?? []) {
      await client.query(`update students set family_id = $1 where id = $2`, [familyId, studentId]);
    }
    await client.query("commit");
    await audit({
      actor: input.actor,
      action: "family.create",
      entityId: familyId,
      after: { code, name, guardian: guardianName, students: input.studentIds ?? [], overriddenDuplicate: Boolean(duplicate) },
    });
    return { ok: true, familyId, code, duplicate: duplicate ?? undefined };
  } catch (error) {
    await client.query("rollback").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

export type AddGuardianInput = {
  familyId: number;
  name: string;
  role?: string;
  phone?: string | null;
  email?: string | null;
  userId?: number | null;
  aqUserId?: number | null;
  studentIds?: number[];
  actor: Actor;
};

/**
 * Ajouter un tuteur à une famille existante : le second parent, la grand-mère,
 * le tuteur légal. Aucun blocage sur un contact déjà vu — la famille est
 * justement l'endroit où deux personnes partagent un numéro.
 */
export async function addGuardian(input: AddGuardianInput): Promise<FamilyResult & { guardianId?: number }> {
  const name = String(input.name ?? "").trim();
  if (!name) return { ok: false, status: 400, error: "Le nom du tuteur est nécessaire." };
  const role: GuardianRole = isGuardianRole(input.role) ? input.role : "guardian";
  const phone = String(input.phone ?? "").trim();
  if (phone) {
    const verdict = normalizePhone(phone);
    if (!verdict.ok) return { ok: false, status: 400, error: "Ce numéro de téléphone est incomplet : il faut au moins huit chiffres." };
  }
  const { rows: famille } = await pool.query<{ code: string; name: string }>(`select code, name from families where id = $1`, [input.familyId]);
  if (!famille.length) return { ok: false, status: 404, error: "Cette famille n'existe pas." };

  if (input.aqUserId !== undefined && input.aqUserId !== null) {
    const { rowCount } = await pool.query(`select 1 from aq_users where id = $1`, [input.aqUserId]);
    if (!rowCount) return { ok: false, status: 400, error: "Ce compte Ahl Al-Quran n'existe pas." };
  }

  const client = await pool.connect();
  try {
    await client.query("begin");
    const { rows } = await client.query<{ id: number }>(
      `insert into family_guardians (family_id, name, role, phone, email, user_id, aq_user_id, is_primary)
       values ($1, $2, $3, $4, $5, $6, $7, false) returning id`,
      [input.familyId, name, role, phone || null, String(input.email ?? "").trim() || null, input.userId ?? null, input.aqUserId ?? null],
    );
    const guardianId = rows[0].id;
    for (const studentId of input.studentIds ?? []) {
      await client.query(
        `insert into family_guardian_students (guardian_id, student_id) values ($1, $2) on conflict do nothing`,
        [guardianId, studentId],
      );
    }
    await client.query("commit");
    await audit({ actor: input.actor, action: "family.guardian.add", entityId: input.familyId, after: { guardian: name, role, scoped: input.studentIds ?? [] } });
    return { ok: true, familyId: input.familyId, code: famille[0].code, guardianId };
  } catch (error) {
    await client.query("rollback").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

/** Confier des enfants à un tuteur — ou lui rendre toute la famille (liste vide). */
export async function setGuardianScope(input: { guardianId: number; studentIds: number[]; actor: Actor }): Promise<{ ok: boolean; status: number; error?: string }> {
  const { rows: tuteur } = await pool.query<{ family_id: number }>(`select family_id from family_guardians where id = $1`, [input.guardianId]);
  if (!tuteur.length) return { ok: false, status: 404, error: "Ce tuteur n'existe pas." };
  const familyId = tuteur[0].family_id;
  const client = await pool.connect();
  try {
    await client.query("begin");
    await client.query(`delete from family_guardian_students where guardian_id = $1`, [input.guardianId]);
    for (const studentId of input.studentIds) {
      await client.query(`insert into family_guardian_students (guardian_id, student_id) values ($1, $2) on conflict do nothing`, [input.guardianId, studentId]);
    }
    await client.query("commit");
  } catch (error) {
    await client.query("rollback").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
  await audit({ actor: input.actor, action: "family.guardian.scope", entityId: familyId, after: { guardianId: input.guardianId, studentIds: input.studentIds } });
  return { ok: true, status: 200 };
}

/** Rattacher un enfant à une famille (une fratrie qui se recompose). */
export async function linkStudent(input: { familyId: number; studentId: number; actor: Actor }): Promise<{ ok: boolean; status: number; error?: string }> {
  const { rows: famille } = await pool.query(`select 1 from families where id = $1`, [input.familyId]);
  if (!famille.length) return { ok: false, status: 404, error: "Cette famille n'existe pas." };
  const { rows: eleve } = await pool.query<{ family_id: number | null }>(`select family_id from students where id = $1`, [input.studentId]);
  if (!eleve.length) return { ok: false, status: 404, error: "Cet élève n'existe pas." };
  await pool.query(`update students set family_id = $1 where id = $2`, [input.familyId, input.studentId]);
  await audit({ actor: input.actor, action: "family.student.link", entityId: input.familyId, before: { familyId: eleve[0].family_id }, after: { studentId: input.studentId } });
  return { ok: true, status: 200 };
}

export async function unlinkStudent(input: { studentId: number; actor: Actor }): Promise<{ ok: boolean; status: number; error?: string }> {
  const { rows: eleve } = await pool.query<{ family_id: number | null }>(`select family_id from students where id = $1`, [input.studentId]);
  if (!eleve.length) return { ok: false, status: 404, error: "Cet élève n'existe pas." };
  await pool.query(`update students set family_id = null where id = $1`, [input.studentId]);
  await audit({ actor: input.actor, action: "family.student.unlink", entityId: eleve[0].family_id ?? 0, before: { studentId: input.studentId } });
  return { ok: true, status: 200 };
}

/**
 * Lier un tuteur Otrojah à un compte Ahl Al-Quran : la famille existe des deux
 * côtés. Le lien est SOUPLE — aucune clé étrangère entre les deux écoles — et
 * validé ici, une fois, à la main de la direction.
 */
export async function linkGuardianToAqUser(input: { guardianId: number; aqUserId: number | null; actor: Actor }): Promise<{ ok: boolean; status: number; error?: string }> {
  const { rows: tuteur } = await pool.query<{ family_id: number }>(`select family_id from family_guardians where id = $1`, [input.guardianId]);
  if (!tuteur.length) return { ok: false, status: 404, error: "Ce tuteur n'existe pas." };
  if (input.aqUserId !== null) {
    const { rowCount } = await pool.query(`select 1 from aq_users where id = $1`, [input.aqUserId]);
    if (!rowCount) return { ok: false, status: 400, error: "Ce compte Ahl Al-Quran n'existe pas." };
  }
  await pool.query(`update family_guardians set aq_user_id = $1 where id = $2`, [input.aqUserId, input.guardianId]);
  await audit({ actor: input.actor, action: "family.guardian.aq", entityId: tuteur[0].family_id, after: { guardianId: input.guardianId, aqUserId: input.aqUserId } });
  return { ok: true, status: 200 };
}

/**
 * Les enfants qu'un compte voit **par la famille** (et non par `parentId`).
 *
 * C'est ce qui branche « un compte parent, plusieurs enfants » : un père qui a
 * deux enfants dans deux familles différentes — une recomposée — les voit tous
 * les deux, parce qu'il est tuteur des deux. Un tuteur dont le périmètre est
 * limité ne voit que ses enfants.
 */
export async function guardianStudentIds(userId: number): Promise<number[]> {
  const { rows } = await pool.query<{ id: number }>(
    `select distinct s.id
       from students s
       join family_guardians g on g.family_id = s.family_id
      where g.user_id = $1
        and (not exists (select 1 from family_guardian_students p where p.guardian_id = g.id)
             or exists (select 1 from family_guardian_students p where p.guardian_id = g.id and p.student_id = s.id))`,
    [userId],
  );
  return rows.map((row) => row.id);
}

/** Ce qu'un tuteur Otrojah voit d'une famille Ahl Al-Quran : la même maison. */
export async function familyAqLink(familyId: number): Promise<number[]> {
  const { rows } = await pool.query<{ aq_user_id: number }>(
    `select aq_user_id from family_guardians where family_id = $1 and aq_user_id is not null`,
    [familyId],
  );
  return rows.map((row) => row.aq_user_id);
}

/** L'aperçu d'un import, sans rien écrire : ce que l'école relit avant d'appuyer. */
export async function previewFamilyImport(rows: readonly FamilyRow[]): Promise<FamilyImportPlan> {
  return planFamilyImport(rows, await knownContacts("otrojah"));
}

export type ImportOutcome = {
  created: number;
  linked: number;
  rejected: number;
  summary: string;
  errors: string[];
};

/**
 * Applique un import. Une ligne refusée n'arrête pas les autres : l'école voit
 * à la fin ce qui est entré et ce qui n'est pas entré, ligne par ligne.
 */
export async function applyFamilyImport(rows: readonly FamilyRow[], actor: Actor): Promise<ImportOutcome> {
  const plan = await previewFamilyImport(rows);
  const contacts = await knownContacts("otrojah");
  const { rows: admissionRows } = await pool.query<{ id: number; admission_no: string; family_id: number | null }>(
    `select id, admission_no, family_id from students`,
  );
  const parAdmission = new Map(admissionRows.map((row) => [String(row.admission_no).toLowerCase(), row.id]));
  const familleDe = new Map(admissionRows.map((row) => [row.id, row.family_id]));

  let created = 0;
  let linked = 0;
  const errors: string[] = [];

  for (const entry of plan.entries) {
    if (entry.status === "rejected") {
      errors.push(`Ligne ${entry.line} : ${entry.familyName || "sans nom"} — ${entry.reason === "noGuardian" ? "aucun tuteur" : entry.reason === "badRole" ? "rôle inconnu" : entry.reason === "badPhone" ? "téléphone invalide" : "famille sans nom"}.`);
      continue;
    }
    if (entry.status === "duplicate") {
      const studentIds = rows
        .filter((row) => row.line === entry.line)
        .flatMap((row) => (row.children ?? "").split(/[;,]/).map((value) => value.trim()).filter(Boolean))
        .map((admission) => parAdmission.get(admission.toLowerCase()))
        .filter((id): id is number => typeof id === "number")
        .filter((id) => {
          const actuelle = familleDe.get(id) ?? null;
          if (actuelle !== null && actuelle !== entry.reason.familyId) {
            errors.push(`Ligne ${entry.line} : un enfant est déjà dans une autre famille — non déplacé.`);
            return false;
          }
          return true;
        });
      const ajout = await addGuardian({
        familyId: entry.reason.familyId,
        name: entry.guardianName,
        phone: null,
        email: null,
        studentIds,
        actor,
      });
      if (ajout.ok) linked += 1;
      else errors.push(`Ligne ${entry.line} : ${ajout.error}`);
      continue;
    }
    const inconnus = entry.children.filter((admission) => !parAdmission.has(admission.toLowerCase()));
    if (inconnus.length) errors.push(`Ligne ${entry.line} : numéro(s) d'admission inconnu(s) — ${inconnus.join(", ")}.`);
    // Un enfant déjà dans une AUTRE famille n'est pas déplacé en silence :
    // l'import le signale, la direction tranche. Déplacer une fratrie sans le
    // dire changerait qui reçoit les messages de cette famille.
    const studentIds: number[] = [];
    for (const [admission, id] of entry.children.map((valeur) => [valeur, parAdmission.get(valeur.toLowerCase())] as const)) {
      if (id === undefined) continue;
      const actuelle = familleDe.get(id) ?? null;
      if (actuelle !== null) {
        errors.push(`Ligne ${entry.line} : ${admission} est déjà dans une autre famille — non déplacé.`);
        continue;
      }
      studentIds.push(id);
    }
    const result = await createFamily({
      name: entry.familyName,
      guardianName: entry.guardianName,
      role: entry.role,
      phone: entry.phone,
      email: entry.email,
      studentIds,
      actor,
      // L'import a déjà montré ses doublons à l'écran : on ne le bloque pas deux fois.
      force: true,
    });
    if (result.ok) created += 1;
    else errors.push(`Ligne ${entry.line} : ${result.error}`);
    void contacts;
  }

  const summary = importSummary(plan);
  await audit({ actor, action: "family.import", entityId: 0, after: { created, linked, rejected: plan.counts.rejected, lines: plan.entries.length } });
  return { created, linked, rejected: plan.counts.rejected, summary, errors };
}
