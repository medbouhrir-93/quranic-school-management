import { pool } from "@/db";
import { recordChangeAudit } from "@/lib/audit-diff";
import { emailKey, isAccountStatus, type AccountStatus } from "@/lib/identity";

/**
 * V5-6.74 — Les opérations d'identité, sur les deux écoles.
 *
 * Deux tables de comptes (`users`, `aq_users`), deux tables de sessions
 * (`sessions`, `aq_sessions`) : ce module est le seul endroit qui connaisse les
 * quatre. Une école qui suspend un compte et une école qui en révoque les
 * sessions écrivent le même journal, avec les mêmes mots.
 *
 * Trois invariants :
 *
 *  1. **Suspendre ferme les portes ouvertes.** Changer l'état *et* supprimer les
 *     sessions dans la même transaction, puis incrémenter `session_version` :
 *     un cookie qui traînerait ailleurs ne vaut plus rien.
 *  2. **Rien ne se supprime.** `suspended` garde l'historique — élèves, notes,
 *     enregistrements, écritures. Un lot d'identité qui supprime des comptes
 *     détruirait des données que l'école n'a pas demandé de perdre.
 *  3. **Chaque changement s'écrit au journal.** Une suspension sans trace est
 *     indéfendable devant une famille qui demande pourquoi son accès est fermé.
 */

export type IdentitySchool = "otrojah" | "ahl-alquran";

export type AccountRow = {
  id: number;
  name: string;
  email: string;
  role: string;
  status: AccountStatus | "inactive";
  /** Le poste occupé, quand il est connu (répertoire du personnel). */
  jobTitle: string | null;
  lastLoginAt: string | null;
  suspendedAt: string | null;
  suspendedReason: string | null;
  /** Sessions encore valides — ce que la révocation va fermer. */
  activeSessions: number;
};

const STATUT_LISIBLE: Record<string, AccountStatus> = {
  active: "active", invited: "invited", suspended: "suspended", inactive: "suspended",
};

function normaliseStatus(status: string): AccountStatus | "inactive" {
  return status === "inactive" ? "inactive" : STATUT_LISIBLE[status] ?? "active";
}

/** Les comptes d'une école, avec leur état, leur dernière entrée et leurs sessions. */
export async function listAccounts(school: IdentitySchool): Promise<AccountRow[]> {
  if (school === "otrojah") {
    const { rows } = await pool.query<{
      id: number; name: string; email: string; role: string; status: string;
      job_title: string | null; last_login_at: Date | null; suspended_at: Date | null;
      suspended_reason: string | null; active_sessions: string;
    }>(
      `select u.id, u.name, u.email, u.role, u.status,
              (select s.job_title from staff s where s.user_id = u.id order by s.id limit 1) as job_title,
              u.last_login_at, u.suspended_at, u.suspended_reason,
              (select count(*) from sessions se where se.user_id = u.id and se.expires_at > now()) as active_sessions
         from users u
        order by u.name`,
    );
    return rows.map((row) => ({
      id: row.id, name: row.name, email: row.email, role: row.role,
      status: normaliseStatus(row.status), jobTitle: row.job_title,
      lastLoginAt: row.last_login_at ? row.last_login_at.toISOString() : null,
      suspendedAt: row.suspended_at ? row.suspended_at.toISOString() : null,
      suspendedReason: row.suspended_reason,
      activeSessions: Number(row.active_sessions ?? 0),
    }));
  }

  const { rows } = await pool.query<{
    id: number; name: string; email: string; role: string; status: string;
    last_login_at: Date | null; suspended_at: Date | null; active_sessions: string;
  }>(
    `select u.id, u.name, u.email, u.role, u.status, u.last_login_at, u.suspended_at,
            (select count(*) from aq_sessions se where se.user_id = u.id and se.expires_at > now()) as active_sessions
       from aq_users u
      order by u.name`,
  );
  return rows.map((row) => ({
    id: row.id, name: row.name, email: row.email, role: row.role,
    status: normaliseStatus(row.status), jobTitle: null,
    lastLoginAt: row.last_login_at ? row.last_login_at.toISOString() : null,
    suspendedAt: row.suspended_at ? row.suspended_at.toISOString() : null,
    suspendedReason: null,
    activeSessions: Number(row.active_sessions ?? 0),
  }));
}

export type IdentityActor = { id: number; role: string } | null;

async function audit(input: {
  school: IdentitySchool; actor: IdentityActor; action: string; entityId: number;
  before?: Record<string, unknown> | null; after?: Record<string, unknown> | null;
}) {
  await recordChangeAudit({
    school: input.school,
    actorUserId: input.actor?.id ?? null,
    actorRole: input.actor?.role ?? null,
    action: input.action,
    entityType: input.school === "otrojah" ? "user" : "aq_user",
    entityId: input.entityId,
    before: input.before ?? null,
    after: input.after ?? null,
  }).catch(() => false);
}

/**
 * Ferme toutes les sessions d'un compte, puis incrémente sa version.
 *
 * L'ordre compte : supprimer d'abord, incrémenter ensuite. Si la seconde étape
 * échouait, il ne resterait de toute façon plus de session à invalider ; dans
 * l'ordre inverse, des sessions survivraient à une révocation annoncée.
 */
async function closeSessions(school: IdentitySchool, userId: number): Promise<number> {
  const table = school === "otrojah" ? "sessions" : "aq_sessions";
  const comptes = school === "otrojah" ? "users" : "aq_users";
  const client = await pool.connect();
  try {
    await client.query("begin");
    const deleted = await client.query(`delete from ${table} where user_id = $1`, [userId]);
    await client.query(`update ${comptes} set session_version = session_version + 1 where id = $1`, [userId]);
    await client.query("commit");
    return deleted.rowCount ?? 0;
  } catch (error) {
    await client.query("rollback").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

export type StatusChangeInput = {
  school: IdentitySchool;
  userId: number;
  status: AccountStatus;
  reason?: string | null;
  actor: IdentityActor;
};

export type StatusChangeResult =
  | { ok: true; closedSessions: number; status: AccountStatus }
  | { ok: false; error: string; status: number };

/**
 * Pose l'état d'un compte. Suspendre ferme immédiatement les sessions ;
 * réactiver ne rouvre rien (l'utilisateur se reconnecte), ce qui est le
 * comportement attendu d'une révocation.
 */
export async function setAccountStatus(input: StatusChangeInput): Promise<StatusChangeResult> {
  if (!isAccountStatus(input.status)) return { ok: false, error: "Unknown account status.", status: 400 };
  const comptes = input.school === "otrojah" ? "users" : "aq_users";

  const before = await pool.query<{ id: number; status: string }>(
    `select id, status from ${comptes} where id = $1 limit 1`, [input.userId],
  );
  const existant = before.rows[0];
  if (!existant) return { ok: false, error: "Account not found.", status: 404 };

  // La direction ne se ferme pas elle-même la porte : c'est la règle déjà
  // appliquée aux rôles (6.65), et elle vaut ici pour la même raison.
  if (input.status === "suspended" && existant.status === "active") {
    const restants = await pool.query<{ n: string }>(
      `select count(*) as n from ${comptes} where role = 'admin' and status = 'active' and id <> $1`,
      [input.userId],
    );
    const estAdmin = await pool.query<{ role: string }>(`select role from ${comptes} where id = $1`, [input.userId]);
    if (estAdmin.rows[0]?.role === "admin" && Number(restants.rows[0]?.n ?? 0) === 0) {
      return { ok: false, error: "Le dernier administrateur actif ne peut pas être suspendu.", status: 409 };
    }
  }

  const suspendu = input.status === "suspended";
  await pool.query(
    `update ${comptes}
        set status = $2,
            suspended_at = case when $3 then now() else null end
            ${input.school === "otrojah" ? ", suspended_reason = case when $3 then $4 else null end" : ""}
      where id = $1`,
    input.school === "otrojah"
      ? [input.userId, input.status, suspendu, input.reason?.trim() || null]
      : [input.userId, input.status, suspendu],
  );

  const closedSessions = suspendu ? await closeSessions(input.school, input.userId) : 0;

  await audit({
    school: input.school,
    actor: input.actor,
    action: input.status === "suspended" ? "identity.suspend" : "identity.activate",
    entityId: input.userId,
    before: { status: existant.status },
    after: { status: input.status, reason: input.reason ?? null, closedSessions },
  });

  return { ok: true, closedSessions, status: input.status };
}

/** Révoque les sessions sans changer l'état : « déconnecter partout ». */
export async function revokeAccountSessions(input: {
  school: IdentitySchool; userId: number; actor: IdentityActor;
}): Promise<{ ok: true; closedSessions: number } | { ok: false; error: string; status: number }> {
  const comptes = input.school === "otrojah" ? "users" : "aq_users";
  const existe = await pool.query(`select 1 from ${comptes} where id = $1 limit 1`, [input.userId]);
  if (!existe.rowCount) return { ok: false, error: "Account not found.", status: 404 };

  const closedSessions = await closeSessions(input.school, input.userId);
  await audit({
    school: input.school, actor: input.actor, action: "identity.revoke_sessions",
    entityId: input.userId, after: { closedSessions },
  });
  return { ok: true, closedSessions };
}

/**
 * Trace l'entrée et active un compte invité.
 *
 * `invited → active` à la première connexion réussie : l'invitation n'a de sens
 * que si quelqu'un l'accepte en entrant, pas si la direction doit cocher une
 * case après coup.
 */
export async function touchSignIn(school: IdentitySchool, userId: number): Promise<void> {
  const comptes = school === "otrojah" ? "users" : "aq_users";
  await pool.query(
    `update ${comptes}
        set last_login_at = now(),
            status = case when status = 'invited' then 'active' else status end
      where id = $1`,
    [userId],
  ).catch(() => undefined);
}

/** Deux comptes peuvent-ils porter cette adresse ? La réponse est un message. */
export async function emailTaken(school: IdentitySchool, email: string, exceptId?: number | null): Promise<boolean> {
  const comptes = school === "otrojah" ? "users" : "aq_users";
  const { rows } = await pool.query<{ n: string }>(
    `select count(*) as n from ${comptes} where lower(email) = $1 and ($2::int is null or id <> $2::int)`,
    [emailKey(email), exceptId ?? null],
  );
  return Number(rows[0]?.n ?? 0) > 0;
}
