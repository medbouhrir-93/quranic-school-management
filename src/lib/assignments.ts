/**
 * V5-7.05 (M1, 0034) — Les affectations : qui travaille où, écrit par la direction.
 *
 * La décision (journal, lignes 7 et 8) : **un rôle s'attribue par programme**, et
 * la même personne peut travailler dans les deux. 0034 a posé les tables ;
 * `roles.ts` en a donné la lecture (`listTemplates`, `assignmentsOf`). Ce module
 * ajoute l'écriture, avec les gardes — et rien d'autre.
 *
 * Pourquoi un fichier séparé de `roles.ts` : `roles.ts` répond « quels droits
 * pour ce rôle dans cette école », et n'a pas à connaître les programmes. Ici on
 * répond « ce compte, dans ce programme, avec ce rôle ». Deux questions, deux
 * fichiers, une seule règle d'anti-escalade partagée.
 *
 * CE QUE CE MODULE REFUSE, ET POURQUOI
 *
 *  1. **Un modèle ne s'attribue pas.** `is_template` est un point de départ : la
 *     clé `modele-enseignant` n'a pas à se retrouver sur une ligne d'affectation.
 *     On clone d'abord, on attribue ensuite. Le refus est ici, pas seulement dans
 *     l'écran.
 *  2. **Un rôle archivé ne s'attribue pas non plus** — il ne figure déjà plus
 *     dans `roleKnown`.
 *  3. **Personne n'attribue un rôle plus large que son propre accès.** C'est
 *     l'anti-escalade de `roles.ts`, appliquée à l'affectation : sans elle, la
 *     permission de nommer devient la permission d'être tout le monde, un cran
 *     plus loin que pour l'édition des rôles.
 *  4. **On n'efface pas une affectation, on la révoque.** Comme pour les comptes,
 *     l'historique d'une délégation se relit : `revoked_at` est obligatoire.
 *  5. **En mode « compte hérité » (aucune identité canonique), on n'écrit pas.**
 *     Aujourd'hui `platform_users` est vide : les 45 comptes réels vivent dans
 *     `users` et `aq_users`. Écrire une affectation sous une identité inventée
 *     créerait une ligne qui ne désigne personne. Le module le dit, et propose le
 *     chemin juste : la file d'arbitrage (0033) d'abord.
 *
 * Toutes les lectures sont défensives (`to_regclass`) : une base sans 0034 doit
 * répondre « pas encore », jamais une erreur 500.
 */

import { pool } from "@/db";
import { writeAudit, type School } from "@/lib/school-access";
import { effectivePermissions, roleKnown, rolesAvailable } from "@/lib/roles";

/**
 * Le programme est la clé stable de 0032 (`otrojah`, `ahl-alquran`, et demain
 * `ramadan`, `feminin`). Il n'est **pas** égal au nom de l'école : 0032 a
 * précisément établi qu'une école peut porter plusieurs programmes. On garde
 * donc le type ouvert, et c'est la table `programs` qui tranche.
 */
export type ProgramKey = string;

export type Actor = { userId: number | null; role: string | null };

/** Un compte tel que les tables héritées le connaissent (avant cutover). */
export type LegacyAccount = {
  /** `users` ou `aq_users` : la provenance, jamais effacée. */
  sourceSystem: "users" | "aq_users";
  sourceUserId: number;
  name: string;
  email: string;
  /** Le rôle inscrit dans la table héritée — il ne vaut que par défaut. */
  role: string;
  /** Identité canonique, si la correspondance permanente la connaît. */
  platformUserId: string | null;
  /** Le poste occupé, quand il est connu. */
  jobTitle: string | null;
  /** Affectations existantes, rattachées à cette identité canonique. */
  assignments: AssignmentRow[];
};

export type AssignmentRow = {
  id: number;
  programKey: string;
  programName: string;
  roleKey: string;
  roleLabel: string | null;
  status: "active" | "suspended" | "revoked";
  grantedAt: string;
  revokedAt: string | null;
  scopes: { type: string; ref: string }[];
};

/**
 * Ce que l'écran reçoit pour pouvoir travailler : les comptes, les programmes,
 * les rôles attribuables, les modèles, et l'état du pont d'identité.
 *
 * `canonical: false` n'est pas une erreur : c'est l'état réel de la base
 * aujourd'hui. L'écran affiche la préparation et n'ouvre pas les boutons qui
 * écriraient dans le vide.
 */
export type AssignmentBoard = {
  available: boolean;
  canonical: boolean;
  programs: { key: string; name: string }[];
  roles: { roleKey: string; label: string | null; permissions: number }[];
  templates: { roleKey: string; label: string; permissions: number }[];
  accounts: LegacyAccount[];
  counts: { accounts: number; assignments: number; linked: number };
  /** Détail lisible quand `canonical` est faux : ce qui manque, et où. */
  blocker: string | null;
};

const PROGRAMS_KEY: Record<School, ProgramKey> = {
  otrojah: "otrojah",
  "ahl-alquran": "ahl-alquran",
};

async function tableExists(name: string): Promise<boolean> {
  try {
    const result = await pool.query<{ present: boolean }>(
      `select to_regclass('public.${name}') is not null as present`,
    );
    return result.rows[0]?.present === true;
  } catch {
    return false;
  }
}

/** 0034 appliquée ? Lue une fois par processus de rendu, comme `rolesAvailable`. */
let assignmentsAvailable: boolean | null = null;

export async function assignmentsReady(force = false): Promise<boolean> {
  if (assignmentsAvailable !== null && !force) return assignmentsAvailable;
  assignmentsAvailable = (await tableExists("role_assignments"))
    && (await tableExists("role_assignment_scopes"))
    && (await tableExists("programs"));
  return assignmentsAvailable;
}

/** Pour les tests : oublie le cache d'une exécution à l'autre. */
export function resetAssignmentsCache(): void {
  assignmentsAvailable = null;
}

/**
 * Les programmes d'une école : ceux de `programs` dont la clé correspond à
 * l'école, plus ceux qu'une migration ultérieure y ajoutera.
 *
 * `programs` ne porte pas de colonne « école » : 0032 part du principe qu'un
 * programme est identifié par sa clé stable. Tant que `program_key` n'existe pas
 * dans `students`, `classes` et le reste, la correspondance est **celle des
 * clés connues** — et elle est dite ici, une seule fois, plutôt que dispersée.
 */
export async function programsOf(_school: School): Promise<{ key: string; name: string }[]> {
  if (!(await tableExists("programs"))) return [];
  try {
    const rows = await pool.query<{ key: string; name: Record<string, string> | null }>(
      "select key, name from programs where status = 'active' order by position, key",
    );
    return rows.rows.map((row) => ({
      key: row.key,
      name: row.name?.fr || row.name?.en || row.name?.ar || row.key,
    }));
  } catch {
    return [];
  }
}

/**
 * Le pont d'identité existe-t-il pour de vrai ?
 *
 * Trois signes, du plus fort au plus faible :
 *
 *  1. `migration_identity_map` porte au moins une correspondance vers un compte
 *     canonique **existant** ;
 *  2. `platform_users` n'est pas vide (une installation neuve l'a rempli) ;
 *  3. sinon : non. Et c'est un fait, pas une panne — la file d'arbitrage de 0033
 *     est là pour ça.
 *
 * On ne devine jamais une identité à partir d'une adresse : la décision 10
 * l'interdit, et c'est justement ce qu'un pont automatique ferait.
 */
async function identityBridge(): Promise<{ canonical: boolean; linked: number; message: string | null }> {
  const hasMap = await tableExists("migration_identity_map");
  const hasPlatformUsers = await tableExists("platform_users");
  if (!hasMap || !hasPlatformUsers) {
    return {
      canonical: false,
      linked: 0,
      message: "Les tables du compte canonique manquent : l'installation du portail n'a pas été faite sur cette base.",
    };
  }
  try {
    const result = await pool.query<{ linked: number; canonical: number }>(
      `select
         (select count(*)::int from migration_identity_map m
            join platform_users p on p.id = m.platform_user_id) as linked,
         (select count(*)::int from platform_users) as canonical`,
    );
    const linked = result.rows[0]?.linked ?? 0;
    const canoniques = result.rows[0]?.canonical ?? 0;
    if (linked > 0) return { canonical: true, linked, message: null };
    return {
      canonical: false,
      linked,
      message: canoniques === 0
        ? "Aucun compte canonique n'existe encore dans cette base : les affectations nommeraient "
          + "des identités absentes. La file d'arbitrage (0033) doit être vidée d'abord, par la direction."
        : "Des comptes canoniques existent, mais aucun compte hérité n'y est rattaché : une affectation "
          + "ne désignerait personne. La file d'arbitrage (0033) doit être vidée d'abord, par la direction.",
    };
  } catch (error) {
    console.error("Identity bridge check failed", error);
    return { canonical: false, linked: 0, message: "Le pont d'identité n'a pas pu être lu." };
  }
}

/** Les rôles attribuables d'une école : ni modèles, ni archivés. */
async function assignableRoles(school: School): Promise<{ roleKey: string; label: string | null; permissions: number }[]> {
  if (!(await rolesAvailable())) return [];
  try {
    const rows = await pool.query<{ role_key: string; display_name: string | null; n: number }>(
      `select r.role_key, r.display_name,
              (select count(*)::int from role_permissions rp
                where rp.school = r.school and rp.role_key = r.role_key) as n
         from roles r
        where r.school = $1 and r.status = 'active' and r.is_template is not true
        order by r.position, r.role_key`,
      [school],
    );
    return rows.rows.map((row) => ({ roleKey: row.role_key, label: row.display_name, permissions: row.n }));
  } catch {
    return [];
  }
}

/**
 * La liste CLIQUABLE des modeles. Pas une regle metier : `roleKnown` est la
 * seule autorite sur « ce role existe-t-il ». Mais un ecran qui n'afficherait
 * que les rôles etiquetes `is_template` afficherait « rien » dans les bases ou
 * l'ecran des rôles a archive les modeles — et la direction croirait qu'il n'y a
 * pas de point de depart.
 */
async function catalogTemplates(school: School): Promise<{ roleKey: string; label: string; permissions: number }[]> {
  if (!(await rolesAvailable())) return [];
  try {
    const rows = await pool.query<{ role_key: string; display_name: string | null; n: number }>(
      `select r.role_key, r.display_name,
              (select count(*)::int from role_permissions rp
                where rp.school = r.school and rp.role_key = r.role_key) as n
         from roles r
        where r.school = $1 and r.is_template = true
        order by r.position, r.role_key`,
      [school],
    );
    return rows.rows.map((row) => ({ roleKey: row.role_key, label: row.display_name ?? row.role_key, permissions: row.n }));
  } catch {
    return [];
  }
}

/**
 * Les comptes de l'école, lus dans la table héritée qui les porte aujourd'hui.
 *
 * C'est le point qui surprend : l'écran s'appelle « affectations », et pourtant
 * il lit `users` / `aq_users`. C'est voulu. Tant que le cutover n'a pas eu lieu,
 * **ce sont ces lignes qui désignent les gens** ; `platform_users` est vide. Un
 * écran qui n'afficherait que les identités canoniques montrerait une liste
 * vide alors que 45 personnes existent — le pire des deux mondes.
 */
async function accountsOf(school: School): Promise<LegacyAccount[]> {
  const source: "users" | "aq_users" = school === "otrojah" ? "users" : "aq_users";
  if (!(await tableExists(source))) return [];
  const hasJobTitle = source === "users" && (await tableExists("staff"));
  try {
    const rows = hasJobTitle
      ? await pool.query<{ id: number; name: string; email: string | null; role: string; job_title: string | null }>(
        `select u.id, u.name, u.email, u.role,
                (select s.job_title from staff s where s.user_id = u.id order by s.id limit 1) as job_title
           from users u order by u.name, u.id`,
      )
      : await pool.query<{ id: number; name: string; email: string | null; role: string }>(
        `select id, name, email, role from ${source} order by name, id`,
      );

    const hasMap = await tableExists("migration_identity_map");
    const map = new Map<number, string | null>();
    if (hasMap) {
      const liens = await pool.query<{ source_user_id: string; platform_user_id: string | null }>(
        "select source_user_id::text, platform_user_id::text from migration_identity_map where source_system = $1",
        [source],
      );
      for (const lien of liens.rows) map.set(Number(lien.source_user_id), lien.platform_user_id);
    }

    const ids = [...new Set([...map.values()].filter((id): id is string => Boolean(id)))];
    const parIdentite = new Map<string, AssignmentRow[]>();
    if (ids.length > 0 && (await assignmentsReady())) {
      const aff = await pool.query<{
        id: number; platform_user_id: string; program_key: string; program_name: Record<string, string> | null;
        role_key: string; display_name: string | null; status: string; granted_at: string; revoked_at: string | null;
        scope_type: string | null; scope_ref: string | null;
      }>(
        `select a.id, a.platform_user_id::text, p.key as program_key, p.name as program_name,
                a.role_key, r.display_name, a.status, a.granted_at, a.revoked_at,
                s.scope_type, s.scope_ref
           from role_assignments a
           join programs p on p.id = a.program_id
           left join roles r on r.school = $2 and r.role_key = a.role_key
           left join role_assignment_scopes s on s.assignment_id = a.id
          where a.platform_user_id = any($1::uuid[])
          order by p.position, a.role_key, s.scope_type`,
        [ids, school],
      );
      for (const ligne of aff.rows) {
        const liste = parIdentite.get(ligne.platform_user_id) ?? [];
        let courante = liste.find((item) => item.id === ligne.id);
        if (!courante) {
          courante = {
            id: ligne.id,
            programKey: ligne.program_key,
            programName: ligne.program_name?.fr || ligne.program_name?.en || ligne.program_key,
            roleKey: ligne.role_key,
            roleLabel: ligne.display_name,
            status: ligne.status as AssignmentRow["status"],
            grantedAt: ligne.granted_at,
            revokedAt: ligne.revoked_at,
            scopes: [],
          };
          liste.push(courante);
        }
        if (ligne.scope_type && ligne.scope_ref) courante.scopes.push({ type: ligne.scope_type, ref: ligne.scope_ref });
        parIdentite.set(ligne.platform_user_id, liste);
      }
    }

    return rows.rows.map((row) => {
      const platformUserId = map.get(row.id) ?? null;
      return {
        sourceSystem: source,
        sourceUserId: row.id,
        name: row.name,
        email: row.email ?? "",
        role: row.role,
        platformUserId,
        jobTitle: "job_title" in row ? (row.job_title as string | null) : null,
        assignments: platformUserId ? parIdentite.get(platformUserId) ?? [] : [],
      };
    });
  } catch (error) {
    console.error("Legacy accounts read failed", error);
    return [];
  }
}

/** Tout ce que l'écran d'affectation doit savoir, en une lecture. */
export async function assignmentBoard(school: School): Promise<AssignmentBoard> {
  const available = await assignmentsReady();
  const [programs, roles, templates, accounts, bridge] = await Promise.all([
    programsOf(school),
    assignableRoles(school),
    catalogTemplates(school),
    accountsOf(school),
    identityBridge(),
  ]);
  const assignments = accounts.reduce((total, compte) => total + compte.assignments.length, 0);
  return {
    available,
    canonical: bridge.canonical,
    programs,
    roles,
    templates,
    accounts,
    counts: { accounts: accounts.length, assignments, linked: bridge.linked },
    blocker: available && bridge.canonical ? null : (available ? bridge.message : "La migration 0034 n'est pas appliquée."),
  };
}

// ============================================================================
// L'ECRITURE
// ============================================================================

export type AssignmentResult =
  | { ok: true; assignment: AssignmentRow }
  | { ok: false; error: string; status: number };

/** Ce que l'ecran envoie : le compte canonique, le programme, le role. */
export type NewAssignment = {
  platformUserId: string;
  programKey: string;
  roleKey: string;
  scopes?: { type: string; ref: string }[];
  note?: string | null;
};

const SCOPE_TYPES = new Set(["halaqa", "group", "students", "family"]);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function cleanScopes(input: unknown): { type: string; ref: string }[] | null {
  if (input === undefined || input === null) return [];
  if (!Array.isArray(input)) return null;
  const out: { type: string; ref: string }[] = [];
  for (const item of input) {
    const type = typeof (item as { type?: unknown })?.type === "string" ? String((item as { type: string }).type) : "";
    const ref = typeof (item as { ref?: unknown })?.ref === "string" ? String((item as { ref: string }).ref).trim() : "";
    if (!SCOPE_TYPES.has(type) || !ref || ref.length > 64) return null;
    if (!out.some((scope) => scope.type === type && scope.ref === ref)) out.push({ type, ref });
  }
  return out;
}

/**
 * Attribue un rôle à un compte dans un programme.
 *
 * Ordre des refus — du plus général au plus précis, pour que le message soit
 * toujours celui qui aide :
 *
 *   1. la table n'existe pas (0034 non appliquée) → 503 ;
 *   2. le rôle est inconnu, archivé, ou c'est un **modèle** → 400 ;
 *   3. le programme n'existe pas → 400 ;
 *   4. l'acteur ne détient pas tous les droits du rôle → 403 ;
 *   5. l'identité n'est pas canonique → 409, avec le chemin (file d'arbitrage) ;
 *   6. la ligne existe déjà (même compte, même programme, même rôle) → 409,
 *      en le disant — un doublon silencieux n'aide personne.
 */
export async function assignRole(school: School, input: NewAssignment, actor: Actor): Promise<AssignmentResult> {
  if (!(await assignmentsReady())) {
    return { ok: false, error: "La migration 0034 n'est pas appliquée : les affectations n'existent pas encore.", status: 503 };
  }
  if (!actor.role) return { ok: false, error: "Session sans rôle : aucune affectation n'est possible.", status: 403 };

  // Le rôle et le programme d'abord : si la demande est mal formée, le refus
  // doit le dire. L'état du pont d'identité vient après — c'est un fait de la
  // base, pas une faute de la personne qui a cliqué.
  const roleKey = String(input.roleKey ?? "").trim();
  if (!roleKey) return { ok: false, error: "Un rôle est requis.", status: 400 };
  // `roleKnown` exclut deja les modeles (`is_template`) et les rôles archives.
  // On l'interroge en premier, donc le refus « modele » se dit ICI : un message
  // « role inconnu » devant une cle `modele-enseignant` laisserait croire a une
  // faute de frappe, alors que c'est une regle.
  if (!(await roleKnown(school, roleKey))) {
    if (roleKey.startsWith("modele-")) {
      return {
        ok: false,
        status: 400,
        error: "Un modèle est un point de départ : il se clone en rôle, puis c'est le rôle qui s'attribue.",
      };
    }
    return { ok: false, error: "Rôle inconnu ou archivé pour cette école.", status: 400 };
  }

  const programKey = String(input.programKey ?? "").trim();
  const programmes = await programsOf(school);
  if (!programmes.some((programme) => programme.key === programKey)) {
    return { ok: false, error: "Programme inconnu.", status: 400 };
  }

  // Anti-escalade : on n'attribue pas un rôle qui détient plus que soi.
  const sien = await effectivePermissions(school, actor.role);
  const vise = await effectivePermissions(school, roleKey);
  const trop = vise.filter((cle) => !sien.includes(cle));
  if (trop.length > 0) {
    return {
      ok: false,
      status: 403,
      error: `Ce rôle détient ${trop.join(", ")}, que vous n'avez pas : vous ne pouvez pas l'attribuer.`,
    };
  }

  const platformUserId = String(input.platformUserId ?? "").trim();
  if (!UUID.test(platformUserId)) {
    return {
      ok: false,
      status: 409,
      error:
        "Ce compte n'a pas d'identité canonique : une affectation le nommerait sans le désigner. "
        + "Rattachez-le d'abord depuis la file d'arbitrage d'identité.",
    };
  }
  const bridge = await identityBridge();
  if (!bridge.canonical) {
    return { ok: false, error: bridge.message ?? "Le pont d'identité n'est pas prêt.", status: 409 };
  }

  const scopes = cleanScopes(input.scopes);
  if (scopes === null) return { ok: false, error: "Portée invalide : une halqa, un groupe, des élèves ou une famille.", status: 400 };

  const client = await pool.connect();
  try {
    await client.query("begin");
    const programme = await client.query<{ id: number; key: string; name: Record<string, string> | null }>(
      "select id, key, name from programs where key = $1",
      [programKey],
    );
    if (!programme.rows[0]) {
      await client.query("rollback");
      return { ok: false, error: "Programme inconnu.", status: 400 };
    }
    const insertion = await client.query<{ id: number; status: string; granted_at: string }>(
      `insert into role_assignments (platform_user_id, program_id, role_key, granted_by, note)
       values ($1, $2, $3, $4, $5)
       on conflict (platform_user_id, program_id, role_key) do nothing
       returning id, status, granted_at`,
      [platformUserId, programme.rows[0].id, roleKey, actor.userId, typeof input.note === "string" ? input.note.slice(0, 500) : null],
    );
    if (!insertion.rows[0]) {
      await client.query("rollback");
      return {
        ok: false,
        error: "Ce rôle est déjà attribué à ce compte dans ce programme. Révoquez l'affectation existante si vous voulez la refaire.",
        status: 409,
      };
    }
    for (const scope of scopes) {
      await client.query(
        "insert into role_assignment_scopes (assignment_id, scope_type, scope_ref) values ($1, $2, $3) on conflict do nothing",
        [insertion.rows[0].id, scope.type, scope.ref],
      );
    }
    await client.query("commit");

    await writeAudit({
      school,
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: "assignment.created",
      entityType: "assignment",
      entityId: insertion.rows[0].id,
      before: null,
      after: { programKey, roleKey, scopes },
      reason: null,
      metadata: { assignmentId: insertion.rows[0].id, programKey },
    }).catch(() => undefined);

    return {
      ok: true,
      assignment: {
        id: insertion.rows[0].id,
        programKey,
        programName: programme.rows[0].name?.fr || programme.rows[0].name?.en || programKey,
        roleKey,
        roleLabel: null,
        status: "active",
        grantedAt: insertion.rows[0].granted_at,
        revokedAt: null,
        scopes,
      },
    };
  } catch (error) {
    await client.query("rollback").catch(() => undefined);
    console.error("Assign role failed", error);
    return { ok: false, error: "Attribution impossible.", status: 500 };
  } finally {
    client.release();
  }
}

/**
 * Révoque une affectation. **On ne supprime jamais la ligne** : elle garde sa
 * date, son auteur et sa note. C'est ce qui permet de répondre à « depuis quand
 * cette personne n'enseigne plus ici ? ».
 *
 * `revoked_at` est exigé par la contrainte `role_assignments_revoked_check` :
 * révoquer sans date est refusé par la base elle-même, pas seulement ici.
 */
export async function revokeAssignment(school: School, assignmentId: number, actor: Actor, note?: string | null): Promise<AssignmentResult> {
  if (!(await assignmentsReady())) {
    return { ok: false, error: "La migration 0034 n'est pas appliquée.", status: 503 };
  }
  if (!actor.role) return { ok: false, error: "Session sans rôle.", status: 403 };
  if (!Number.isSafeInteger(assignmentId) || assignmentId <= 0) {
    return { ok: false, error: "Affectation inconnue.", status: 400 };
  }

  const client = await pool.connect();
  try {
    await client.query("begin");
    const avant = await client.query<{
      id: number; role_key: string; status: string; program_key: string; name: Record<string, string> | null;
    }>(
      `select a.id, a.role_key, a.status, p.key as program_key, p.name
         from role_assignments a join programs p on p.id = a.program_id
        where a.id = $1`,
      [assignmentId],
    );
    const ligne = avant.rows[0];
    if (!ligne) {
      await client.query("rollback");
      return { ok: false, error: "Affectation inconnue.", status: 404 };
    }
    if (ligne.status === "revoked") {
      await client.query("rollback");
      return { ok: false, error: "Cette affectation est déjà révoquée.", status: 409 };
    }

    // Anti-escalade identique à l'attribution : on ne retire que ce qu'on
    // pourrait donner. Sinon, révoquer deviendrait un moyen de désarmer un
    // rôle plus large que soi — la même faille, par la porte de derrière.
    const sien = await effectivePermissions(school, actor.role);
    const vise = await effectivePermissions(school, ligne.role_key);
    const trop = vise.filter((cle) => !sien.includes(cle));
    if (trop.length > 0) {
      await client.query("rollback");
      return {
        ok: false,
        status: 403,
        error: `Cette affectation porte ${trop.join(", ")}, que vous n'avez pas : vous ne pouvez pas la révoquer.`,
      };
    }

    const maj = await client.query<{ revoked_at: string }>(
      `update role_assignments
          set status = 'revoked', revoked_at = now(), revoked_by = $2,
              note = coalesce($3, note)
        where id = $1
        returning revoked_at`,
      [assignmentId, actor.userId, typeof note === "string" ? note.slice(0, 500) : null],
    );
    await client.query("commit");

    await writeAudit({
      school,
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: "assignment.revoked",
      entityType: "assignment",
      entityId: assignmentId,
      before: { programKey: ligne.program_key, roleKey: ligne.role_key, status: ligne.status },
      after: { status: "revoked", revokedAt: maj.rows[0]?.revoked_at ?? null },
      reason: typeof note === "string" ? note : null,
      metadata: { assignmentId, programKey: ligne.program_key },
    }).catch(() => undefined);

    return {
      ok: true,
      assignment: {
        id: assignmentId,
        programKey: ligne.program_key,
        programName: ligne.name?.fr || ligne.name?.en || ligne.program_key,
        roleKey: ligne.role_key,
        roleLabel: null,
        status: "revoked",
        grantedAt: new Date().toISOString(),
        revokedAt: maj.rows[0]?.revoked_at ?? new Date().toISOString(),
        scopes: [],
      },
    };
  } catch (error) {
    await client.query("rollback").catch(() => undefined);
    console.error("Revoke assignment failed", error);
    return { ok: false, error: "Révocation impossible.", status: 500 };
  } finally {
    client.release();
  }
}

/** La clé de programme que l'écran doit présélectionner pour une école. */
export function defaultProgramOf(school: School): ProgramKey {
  return PROGRAMS_KEY[school];
}
