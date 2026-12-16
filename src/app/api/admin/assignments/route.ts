import { getAqUser } from "@/lib/ahl-alquran/auth";
import { getCurrentUser } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";
import { requestOriginAllowed } from "@/lib/request-origin";
import { effectivePermissions } from "@/lib/roles";
import { assignmentBoard, assignRole, revokeAssignment } from "@/lib/assignments";
import type { School } from "@/lib/school-access";

/**
 * V5-7.05 (M1, 0034) — « Qui travaille où », côté serveur.
 *
 * Cette route ne fait aucune règle : elle identifie, vérifie le droit, et délègue
 * à `lib/assignments.ts`. Les gardes d'écriture (anti-escalade, modèle non
 * attribuable, identité canonique) vivent dans la couche qui écrit — un écran
 * n'est qu'une des portes d'entrée.
 *
 * Le droit demandé est `roles.manage` : nommer quelqu'un dans un programme est
 * le même geste que lui donner un rôle, un cran plus loin. Il n'y a pas de droit
 * séparé, et c'est volontaire — deux droits pour un seul geste finissent par
 * diverger.
 *
 * `GET` répond même quand rien n'est attribuable : l'écran a besoin de savoir
 * *pourquoi* (0034 absente ? pont d'identité vide ?) pour le dire, au lieu de
 * rester vide sans explication.
 */

export const dynamic = "force-dynamic";

function schoolOf(request: Request): School | null {
  const value = new URL(request.url).searchParams.get("school");
  if (value === "ahl-alquran") return "ahl-alquran";
  if (value === "otrojah" || value === null) return "otrojah";
  return null;
}

async function identity(school: School) {
  if (school === "ahl-alquran") {
    const user = await getAqUser();
    return user ? { userId: user.id, role: user.role } : null;
  }
  const user = await getCurrentUser();
  return user ? { userId: user.id, role: String(user.role) } : null;
}

async function authorize(school: School) {
  const who = await identity(school);
  if (!who) return { error: Response.json({ error: "Forbidden" }, { status: 403 }) };
  const mine = await effectivePermissions(school, who.role);
  if (!hasPermission(mine, "roles.manage")) {
    return { error: Response.json({ error: "Forbidden", permission: "roles.manage" }, { status: 403 }) };
  }
  return { who, mine };
}

export async function GET(request: Request) {
  const school = schoolOf(request);
  if (!school) return Response.json({ error: "Invalid school" }, { status: 400 });
  const auth = await authorize(school);
  if (auth.error) return auth.error;

  const board = await assignmentBoard(school);
  return Response.json(
    { school, ...board, mine: auth.mine },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(request: Request) {
  const school = schoolOf(request);
  if (!school) return Response.json({ error: "Invalid school" }, { status: 400 });
  const auth = await authorize(school);
  if (auth.error) return auth.error;

  if (!requestOriginAllowed(request)) {
    return Response.json({ error: "Cross-origin request denied" }, { status: 403 });
  }
  if (!(request.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json")) {
    return Response.json({ error: "JSON required" }, { status: 415 });
  }

  let body: {
    action?: unknown; platformUserId?: unknown; programKey?: unknown; roleKey?: unknown;
    scopes?: unknown; note?: unknown; assignmentId?: unknown;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const actor = { userId: auth.who.userId, role: auth.who.role };

  if (body.action === "revoke") {
    const id = Number(body.assignmentId);
    const result = await revokeAssignment(school, id, actor, typeof body.note === "string" ? body.note : null);
    if (!result.ok) return Response.json({ error: result.error }, { status: result.status });
    return Response.json({ assignment: result.assignment, board: await assignmentBoard(school) });
  }

  if (body.action === "assign" || body.action === undefined) {
    const result = await assignRole(school, {
      platformUserId: String(body.platformUserId ?? ""),
      programKey: String(body.programKey ?? ""),
      roleKey: String(body.roleKey ?? ""),
      scopes: body.scopes as { type: string; ref: string }[] | undefined,
      note: typeof body.note === "string" ? body.note : null,
    }, actor);
    if (!result.ok) return Response.json({ error: result.error }, { status: result.status });
    return Response.json({ assignment: result.assignment, board: await assignmentBoard(school) });
  }

  return Response.json({ error: "Unknown action" }, { status: 400 });
}
