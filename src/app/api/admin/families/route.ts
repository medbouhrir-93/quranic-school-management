import { getCurrentUser } from "@/lib/auth";
import { holdsPermission } from "@/lib/server-permissions";
import { csvToRows } from "@/lib/family-csv";
import {
  addGuardian,
  applyFamilyImport,
  createFamily,
  knownContacts,
  linkGuardianToAqUser,
  linkStudent,
  listFamilies,
  previewFamilyImport,
  setGuardianScope,
  unlinkStudent,
} from "@/lib/family-store";
import { detectDuplicate } from "@/lib/families";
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
 * V5-6.75 — Les familles, côté serveur.
 *
 * Une seule route, une seule permission : `students.edit` (« inscrire et
 * modifier des élèves »). Créer une famille, c'est inscrire — la question ne se
 * sépare pas de l'inscription, et un droit de plus aurait été un droit de trop
 * (la leçon du 6.72 : un droit par question, pas un droit par bouton).
 *
 * `GET`  ?school=otrojah&q=…        → les familles, leurs enfants, leurs tuteurs
 * `GET`  ?school=otrojah&preview=1  → les contacts déjà pris (rapprochement)
 * `POST` { action }
 *
 *   · `create`            — une famille et son premier tuteur ;
 *   · `add-guardian`      — le second parent, la grand-mère, le tuteur légal ;
 *   · `guardian-scope`    — confier certains enfants à un tuteur, ou toute la famille ;
 *   · `link-student`      — rattacher un enfant à une famille ;
 *   · `unlink-student`    — l'en retirer, sans toucher à `parent_id` ;
 *   · `link-aq`           — lier un tuteur à un compte Ahl Al-Quran ;
 *   · `import-preview`    — lire un fichier de familles sans rien écrire ;
 *   · `import-apply`      — l'appliquer, ligne par ligne.
 */

export const dynamic = "force-dynamic";

/**
 * Deux droits, selon la question posée :
 *   · `students.edit` — la FAMILLE (créer, tuteurs, périmètre, fusion, import) ;
 *   · `finance.view` / `finance.edit` — l'ARGENT de la famille (relevé, règles de
 *     remise, allocations et crédits).
 *
 * Un enseignant qui peut inscrire un élève n'a pas, pour autant, à voir ce que
 * sa famille doit. C'est le serveur qui tranche, jamais l'écran.
 */
async function authorize(permission: "students.edit" | "finance.view" | "finance.edit") {
  const user = await getCurrentUser();
  if (!user) return { error: Response.json({ error: "Unauthorized" }, { status: 401 }) } as const;
  if (!(await holdsPermission(user, "otrojah", permission))) {
    return {
      error: Response.json(
        { error: permission === "students.edit" ? "Only staff who enrol students can manage families." : "Financial access required.", permission },
        { status: 403 },
      ),
    } as const;
  }
  return { actor: { id: user.id, role: user.role }, user } as const;
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const school = url.searchParams.get("school") === "ahl-alquran" ? "ahl-alquran" : "otrojah";

  // Le relevé d'une famille est une lecture d'argent : `finance.view`.
  const statementFor = Number(url.searchParams.get("statement"));
  if (Number.isSafeInteger(statementFor) && statementFor > 0) {
    const auth = await authorize("finance.view");
    if ("error" in auth) return auth.error;
    const period = url.searchParams.get("period");
    const result = await familyStatementFor(statementFor, period && /^\d{4}-(0[1-9]|1[0-2])$/.test(period) ? period : null);
    if (!result) return Response.json({ error: "Cette famille n'existe pas." }, { status: 404 });
    return Response.json({ ...result, rules: await listDiscountRules("otrojah") });
  }

  const auth = await authorize("students.edit");
  if ("error" in auth) return auth.error;

  if (url.searchParams.get("preview") === "1") {
    const q = url.searchParams.get("q") ?? "";
    const contacts = await knownContacts("otrojah");
    const hit = q.trim() ? detectDuplicate({ name: q, phone: q, email: q }, contacts) : null;
    return Response.json({ contacts: contacts.length, duplicate: hit });
  }

  const families = await listFamilies(school);
  // Les règles et les fusions accompagnent la liste : l'écran n'a pas à faire
  // trois appels pour afficher un panneau.
  const finances = await holdsPermission(auth.user, "otrojah", "finance.view");
  return Response.json({
    school,
    families,
    rules: finances ? await listDiscountRules("otrojah") : [],
    merges: finances ? await listMerges() : [],
  });
}

export async function POST(request: Request) {
  const sonde = await getCurrentUser();
  if (!sonde) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const body = (await request.json().catch(() => ({}))) as {
    action?: string;
    familyId?: number;
    guardianId?: number;
    studentId?: number;
    aqUserId?: number | null;
    name?: string;
    guardianName?: string;
    role?: string;
    phone?: string | null;
    email?: string | null;
    studentIds?: number[];
    force?: boolean;
    csv?: string;
    /** V5-6.76 — facturation famille et fusion. */
    targetFamilyId?: number;
    ruleId?: number;
    adjustmentId?: number;
    kind?: string;
    label?: string;
    amountCents?: number;
    percent?: number | null;
    fromChild?: number;
    period?: string | null;
    note?: string | null;
    reason?: string | null;
    active?: boolean;
  };

  const nombre = (value: unknown) => (typeof value === "number" && Number.isSafeInteger(value) && value > 0 ? value : null);

  // Deux familles d'actions, deux droits : la famille (`students.edit`) et son
  // argent (`finance.edit`). Le relevé, lui, se lit en `GET` (`finance.view`).
  const ACTIONS_ARGENT: readonly string[] = ["rule-save", "rule-toggle", "adjustment-add", "adjustment-void"];
  const besoin: "students.edit" | "finance.edit" = ACTIONS_ARGENT.includes(String(body.action)) ? "finance.edit" : "students.edit";
  const auth = await authorize(besoin);
  if ("error" in auth) return auth.error;
  const actor = auth.actor;

  switch (body.action) {
    case "create": {
      const result = await createFamily({
        name: body.name,
        guardianName: String(body.guardianName ?? ""),
        role: body.role,
        phone: body.phone ?? null,
        email: body.email ?? null,
        studentIds: Array.isArray(body.studentIds) ? body.studentIds.filter((id) => nombre(id) !== null) : [],
        actor,
        force: body.force === true,
      });
      if (!result.ok) return Response.json({ error: result.error, duplicate: result.duplicate ?? null }, { status: result.status });
      return Response.json({ ok: true, familyId: result.familyId, code: result.code, duplicate: result.duplicate ?? null });
    }
    case "add-guardian": {
      const familyId = nombre(body.familyId);
      if (!familyId) return Response.json({ error: "Famille inconnue." }, { status: 400 });
      const result = await addGuardian({
        familyId,
        name: String(body.guardianName ?? ""),
        role: body.role,
        phone: body.phone ?? null,
        email: body.email ?? null,
        aqUserId: body.aqUserId ?? null,
        studentIds: Array.isArray(body.studentIds) ? body.studentIds.filter((id) => nombre(id) !== null) : [],
        actor,
      });
      if (!result.ok) return Response.json({ error: result.error }, { status: result.status });
      return Response.json({ ok: true, guardianId: result.guardianId ?? null });
    }
    case "guardian-scope": {
      const guardianId = nombre(body.guardianId);
      if (!guardianId) return Response.json({ error: "Tuteur inconnu." }, { status: 400 });
      const result = await setGuardianScope({
        guardianId,
        studentIds: Array.isArray(body.studentIds) ? body.studentIds.filter((id) => nombre(id) !== null) : [],
        actor,
      });
      return Response.json({ ok: result.ok, error: result.error ?? null }, { status: result.status });
    }
    case "link-student": {
      const familyId = nombre(body.familyId);
      const studentId = nombre(body.studentId);
      if (!familyId || !studentId) return Response.json({ error: "Famille ou élève inconnu." }, { status: 400 });
      const result = await linkStudent({ familyId, studentId, actor });
      return Response.json({ ok: result.ok, error: result.error ?? null }, { status: result.status });
    }
    case "unlink-student": {
      const studentId = nombre(body.studentId);
      if (!studentId) return Response.json({ error: "Élève inconnu." }, { status: 400 });
      const result = await unlinkStudent({ studentId, actor });
      return Response.json({ ok: result.ok, error: result.error ?? null }, { status: result.status });
    }
    case "link-aq": {
      const guardianId = nombre(body.guardianId);
      if (!guardianId) return Response.json({ error: "Tuteur inconnu." }, { status: 400 });
      const result = await linkGuardianToAqUser({ guardianId, aqUserId: nombre(body.aqUserId ?? null), actor });
      return Response.json({ ok: result.ok, error: result.error ?? null }, { status: result.status });
    }
    case "import-preview": {
      const rows = csvToRows(String(body.csv ?? ""));
      if (!rows.length) return Response.json({ error: "Le fichier ne contient aucune ligne lisible." }, { status: 400 });
      const plan = await previewFamilyImport(rows);
      return Response.json({ plan });
    }
    case "import-apply": {
      const rows = csvToRows(String(body.csv ?? ""));
      if (!rows.length) return Response.json({ error: "Le fichier ne contient aucune ligne lisible." }, { status: 400 });
      const outcome = await applyFamilyImport(rows, actor);
      return Response.json({ ok: true, outcome });
    }
    case "merge": {
      const sourceId = nombre(body.familyId);
      const targetId = nombre(body.targetFamilyId);
      if (!sourceId || !targetId) return Response.json({ error: "Deux familles sont nécessaires pour fusionner." }, { status: 400 });
      const result = await mergeFamilies({ sourceId, targetId, reason: body.reason ?? null, actor });
      if (!result.ok) return Response.json({ error: result.error }, { status: result.status });
      return Response.json({ ok: true, note: result.note, plan: result.plan });
    }
    case "rule-save": {
      const result = await saveDiscountRule({
        id: nombre(body.ruleId) ?? undefined,
        label: String(body.label ?? ""),
        kind: String(body.kind ?? "sibling"),
        fromChild: Number(body.fromChild ?? 2),
        percent: body.percent === null || body.percent === undefined ? null : Number(body.percent),
        amountCents: body.amountCents === null || body.amountCents === undefined ? null : Math.round(Number(body.amountCents)),
        active: body.active !== false,
        actor,
      });
      if (!result.ok) return Response.json({ error: result.error }, { status: result.status });
      return Response.json({ ok: true, id: result.id ?? null });
    }
    case "rule-toggle": {
      const ruleId = nombre(body.ruleId);
      if (!ruleId) return Response.json({ error: "Règle inconnue." }, { status: 400 });
      const result = await toggleDiscountRule({ id: ruleId, active: body.active !== false, actor });
      return Response.json({ ok: result.ok, error: result.error ?? null }, { status: result.status });
    }
    case "adjustment-add": {
      const familyId = nombre(body.familyId);
      if (!familyId) return Response.json({ error: "Famille inconnue." }, { status: 400 });
      const result = await addAdjustment({
        familyId,
        kind: String(body.kind ?? "allocation"),
        label: body.label ?? null,
        amountCents: Math.round(Number(body.amountCents ?? 0)),
        period: body.period ?? null,
        note: body.note ?? null,
        actor,
      });
      if (!result.ok) return Response.json({ error: result.error }, { status: result.status });
      return Response.json({ ok: true, id: result.id ?? null });
    }
    case "adjustment-void": {
      const id = nombre(body.adjustmentId);
      if (!id) return Response.json({ error: "Geste inconnu." }, { status: 400 });
      const result = await voidAdjustment({ id, reason: body.reason ?? null, actor });
      return Response.json({ ok: result.ok, error: result.error ?? null }, { status: result.status });
    }
    default:
      return Response.json({ error: "Action inconnue." }, { status: 400 });
  }
}
